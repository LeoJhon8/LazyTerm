//! 本地终端命令模块（从 commands/terminal.rs 迁移）

use super::output_decoder::OutputDecoder;
use crate::{utils::create_hidden_command, AppState, LocalTerminalSession, ShellInfo};
use portable_pty::{native_pty_system, CommandBuilder, PtySize};
use serde::Serialize;
use std::io::{Read as _, Write};
use std::path::{Component, Path, PathBuf, Prefix};
use tauri::{ipc::Channel, State};
use uuid::Uuid;

const GIT_BASH_INTEGRATION_SCRIPT: &str = r#"# Lazy Terminal Git Bash shell integration.
# This file is generated for one terminal session and removed when it closes.

if [[ -r ~/.bashrc ]]; then
    source ~/.bashrc
fi

if [[ $- == *i* && -z ${LAZYTERM_SHELL_INTEGRATION_ACTIVE:-} ]]; then
    LAZYTERM_SHELL_INTEGRATION_ACTIVE=1
    export LAZYTERM_SHELL_INTEGRATION_ACTIVE

    __lazyterm_prompt_begin() {
        local __lazyterm_exit_code=$?
        __lazyterm_last_exit_code=$__lazyterm_exit_code
        printf '\033]633;D;%s\007' "$__lazyterm_exit_code"
        return "$__lazyterm_exit_code"
    }

    __lazyterm_prompt_ready() {
        local __lazyterm_exit_code=${__lazyterm_last_exit_code:-0}
        if [[ ${PS1:-} != "${__lazyterm_wrapped_ps1:-}" ]]; then
            __lazyterm_wrapped_ps1='\[\033]633;A\007\]'"${PS1:-}"'\[\033]633;B\007\]'
            PS1=$__lazyterm_wrapped_ps1
        fi
        return "$__lazyterm_exit_code"
    }

    case "$(declare -p PROMPT_COMMAND 2>/dev/null)" in
        "declare -a"*)
            PROMPT_COMMAND=(
                __lazyterm_prompt_begin
                "${PROMPT_COMMAND[@]}"
                __lazyterm_prompt_ready
            )
            ;;
        *)
            PROMPT_COMMAND="__lazyterm_prompt_begin${PROMPT_COMMAND:+;$PROMPT_COMMAND};__lazyterm_prompt_ready"
            ;;
    esac

    PS0=$'\033]633;C\007'"${PS0:-}"
fi
"#;

fn is_git_bash_shell(shell: &str) -> bool {
    if !cfg!(target_os = "windows") {
        return false;
    }

    let normalized = shell.replace('/', "\\").to_ascii_lowercase();
    is_git_bash_alias(shell)
        || (normalized.ends_with("\\bash.exe")
            && (normalized.contains("\\git\\")
                || Path::new(shell)
                    .ancestors()
                    .skip(2)
                    .take(2)
                    .any(|root| root.join("git-bash.exe").is_file())))
}

fn is_git_bash_alias(shell: &str) -> bool {
    matches!(shell.to_ascii_lowercase().as_str(), "bash" | "bash.exe" | "git-bash")
}

#[cfg(target_os = "windows")]
fn git_bash_in(root: &Path) -> Option<PathBuf> {
    if !root.is_absolute() {
        return None;
    }

    [r"bin\bash.exe", r"usr\bin\bash.exe"]
        .into_iter()
        .map(|path| root.join(path))
        .find(|path| path.is_file())
}

#[cfg(target_os = "windows")]
fn find_git_bash() -> Option<PathBuf> {
    use std::{env, ffi::OsString};
    use winreg::{
        enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_32KEY, KEY_WOW64_64KEY},
        RegKey,
    };

    for hive in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
        let hive = RegKey::predef(hive);
        for view in [KEY_WOW64_64KEY, KEY_WOW64_32KEY, 0] {
            let bash = hive
                .open_subkey_with_flags(r"SOFTWARE\GitForWindows", KEY_READ | view)
                .and_then(|key| key.get_value::<OsString, _>("InstallPath"))
                .ok()
                .and_then(|root| git_bash_in(Path::new(&root)));
            if bash.is_some() {
                return bash;
            }
        }
    }

    if let Some(bash) = env::var_os("GIT_INSTALL_ROOT").and_then(|root| git_bash_in(Path::new(&root))) {
        return Some(bash);
    }

    let common_locations = [
        ("ProgramW6432", "Git"),
        ("ProgramFiles", "Git"),
        ("ProgramFiles(x86)", "Git"),
        ("LOCALAPPDATA", r"Programs\Git"),
        ("USERPROFILE", r"AppData\Local\Programs\Git"),
    ];
    let bash = common_locations
        .into_iter()
        .filter_map(|(base, relative)| env::var_os(base).map(|base| PathBuf::from(base).join(relative)))
        .chain(std::iter::once(PathBuf::from(r"C:\Program Files\Git")))
        .find_map(|root| git_bash_in(&root));
    if bash.is_some() {
        return bash;
    }

    env::var_os("PATH").and_then(|path| {
        env::split_paths(&path)
            .filter(|directory| directory.is_absolute())
            .find_map(|directory| {
                directory
                    .ancestors()
                    .take(3)
                    .filter(|root| root.join("git-bash.exe").is_file())
                    .find_map(git_bash_in)
            })
    })
}

fn create_git_bash_integration_script(session_id: &str) -> Result<PathBuf, String> {
    let directory = std::env::temp_dir().join("lazy-terminal-shell-integration");
    std::fs::create_dir_all(&directory)
        .map_err(|error| format!("无法创建 Git Bash Shell Integration 临时目录: {error}"))?;

    let path = directory.join(format!("{session_id}.bash"));
    std::fs::write(&path, GIT_BASH_INTEGRATION_SCRIPT)
        .map_err(|error| format!("无法写入 Git Bash Shell Integration 脚本: {error}"))?;
    Ok(path)
}

fn bash_path(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

fn is_wsl_shell(shell: &str) -> bool {
    cfg!(target_os = "windows")
        && shell
            .split_ascii_whitespace()
            .next()
            .is_some_and(|program| program.eq_ignore_ascii_case("wsl.exe"))
}

fn wsl_distribution(shell: &str) -> Option<&str> {
    let (_, args) = shell.split_once(' ')?;
    let args = args.trim_start();
    args.strip_prefix("-d ")
        .or_else(|| args.strip_prefix("--distribution "))
        .map(str::trim)
        .filter(|distribution| !distribution.is_empty())
}

fn wsl_working_directory(path: &str, distribution: Option<&str>) -> Result<String, String> {
    let mut components = Path::new(path).components();
    if let Some(Component::Prefix(prefix)) = components.next() {
        if let Prefix::UNC(server, share) | Prefix::VerbatimUNC(server, share) = prefix.kind() {
            if server.eq_ignore_ascii_case("wsl.localhost") || server.eq_ignore_ascii_case("wsl$") {
                if let Some(distribution) = distribution {
                    if !share.eq_ignore_ascii_case(distribution) {
                        return Err(format!("工作目录不属于 WSL 发行版 {distribution}"));
                    }
                    let path = components.as_path().to_string_lossy().replace('\\', "/");
                    return Ok(format!("/{}", path.trim_start_matches('/')));
                }
            }
        }
    }

    Ok(path.to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalTerminalDirectory {
    path: String,
    wsl_distribution: Option<String>,
}

#[tauri::command]
pub async fn get_local_terminal_directory(shell: String) -> Result<LocalTerminalDirectory, String> {
    if !is_wsl_shell(&shell) {
        let path = std::env::current_dir().map_err(|error| error.to_string())?;
        return Ok(LocalTerminalDirectory {
            path: path.to_string_lossy().into_owned(),
            wsl_distribution: None,
        });
    }

    tauri::async_runtime::spawn_blocking(move || {
        let mut command = create_hidden_command("wsl.exe");
        if let Some(distribution) = wsl_distribution(&shell) {
            command.args(["-d", distribution]);
        }
        let output = command
            .args([
                "--cd",
                "~",
                "--exec",
                "/bin/sh",
                "-c",
                "printenv WSL_DISTRO_NAME; pwd -P",
            ])
            .output()
            .map_err(|error| error.to_string())?;
        if !output.status.success() {
            return Err(format!("无法获取 WSL 工作目录，wsl.exe {}", output.status));
        }

        let stdout = String::from_utf8_lossy(&output.stdout);
        let mut lines = stdout.lines();
        let path = lines
            .next_back()
            .filter(|path| path.starts_with('/'))
            .ok_or_else(|| "wsl.exe 未返回 Linux 工作目录".to_string())?;
        let distribution = wsl_distribution(&shell).or_else(|| lines.next());
        Ok(LocalTerminalDirectory {
            path: path.to_string(),
            wsl_distribution: distribution.map(str::to_string),
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 创建本地终端会话
#[tauri::command]
pub async fn create_terminal(
    on_output: Channel<Option<String>>,
    state: State<'_, AppState>,
    cwd: Option<String>,
    shell: Option<String>,
    shell_args: Option<Vec<String>>,
    admin: Option<bool>,
) -> Result<String, String> {
    let session_id = Uuid::new_v4().to_string();
    let pty_system = native_pty_system();

    let pair = pty_system
        .openpty(PtySize {
            rows: 24,
            cols: 80,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| e.to_string())?;

    let shell_cmd = shell.unwrap_or_else(|| {
        if cfg!(target_os = "windows") {
            "powershell.exe".to_string()
        } else {
            std::env::var("SHELL").unwrap_or_else(|_| "bash".to_string())
        }
    });

    #[cfg(target_os = "windows")]
    let shell_cmd = if is_git_bash_alias(&shell_cmd) {
        find_git_bash()
            .map(|path| path.to_string_lossy().into_owned())
            .unwrap_or(shell_cmd)
    } else {
        shell_cmd
    };
    let is_wsl = is_wsl_shell(&shell_cmd);

    let git_bash_integration_path = if is_git_bash_shell(&shell_cmd) {
        Some(create_git_bash_integration_script(&session_id)?)
    } else {
        None
    };

    let mut cmd = if is_wsl {
        let distribution = wsl_distribution(&shell_cmd);
        let mut c = CommandBuilder::new("wsl.exe");
        c.arg("--cd");
        c.arg(wsl_working_directory(
            cwd.as_deref().unwrap_or("~"),
            distribution,
        )?);
        if let Some(distribution) = distribution {
            c.args(["-d", distribution]);
        } else {
            c.args(shell_cmd.splitn(4, ' ').skip(1));
        }
        // 添加额外的 shell_args
        if let Some(args) = &shell_args {
            for arg in args {
                c.arg(arg);
            }
        }
        c
    } else if cfg!(target_os = "windows") && admin.unwrap_or(false) {
        let mut c = CommandBuilder::new("sudo");
        c.arg("--inline");
        c.arg(shell_cmd);
        if let Some(path) = &git_bash_integration_path {
            c.arg("--rcfile");
            c.arg(bash_path(path));
            c.env("TERM_PROGRAM", "LazyTerminal");
            c.env("LAZYTERM_SHELL_INTEGRATION", "1");
        }
        // 添加额外的 shell_args
        if let Some(args) = &shell_args {
            for arg in args {
                c.arg(arg);
            }
        }
        c
    } else {
        let mut c = CommandBuilder::new(&shell_cmd);
        if let Some(path) = &git_bash_integration_path {
            c.arg("--rcfile");
            c.arg(bash_path(path));
            c.env("TERM_PROGRAM", "LazyTerminal");
            c.env("LAZYTERM_SHELL_INTEGRATION", "1");
        }
        // 添加额外的 shell_args
        if let Some(args) = &shell_args {
            for arg in args {
                c.arg(arg);
            }
        }
        c
    };

    if !is_wsl {
        if let Some(path) = cwd {
            cmd.cwd(path);
        }
    }

    let _child = match pair.slave.spawn_command(cmd) {
        Ok(child) => child,
        Err(error) => {
            if let Some(path) = &git_bash_integration_path {
                let _ = std::fs::remove_file(path);
            }
            return Err(error.to_string());
        }
    };
    drop(pair.slave);

    let master = pair.master;
    let writer = master.take_writer().map_err(|e| e.to_string())?;
    let mut reader = master.try_clone_reader().map_err(|e| e.to_string())?;

    state.local_sessions.lock().unwrap().insert(
        session_id.clone(),
        LocalTerminalSession {
            master,
            writer,
            integration_script_path: git_bash_integration_path,
        },
    );

    let session_id_clone = session_id.clone();
    let local_sessions = state.local_sessions.clone();
    std::thread::spawn(move || {
        let mut buffer = [0u8; 8192];
        let mut decoder = OutputDecoder::default();
        while let Ok(n) = reader.read(&mut buffer) {
            if n == 0 {
                break;
            }
            let text = decoder.push(&buffer[..n]);
            if !text.is_empty() {
                let _ = on_output.send(Some(text));
            }
        }
        let tail = decoder.finish();
        if !tail.is_empty() {
            let _ = on_output.send(Some(tail));
        }

        let should_emit_close = local_sessions
            .lock()
            .unwrap()
            .remove(&session_id_clone)
            .is_some();
        if should_emit_close {
            let _ = on_output.send(None);
        }
    });

    Ok(session_id)
}

/// 获取系统可用的 Shell 列表
#[tauri::command]
pub async fn get_available_shells() -> Result<Vec<ShellInfo>, String> {
    let mut shells = Vec::new();

    if cfg!(target_os = "windows") {
        shells.push(ShellInfo {
            name: "CMD".into(),
            path: "cmd.exe".into(),
            icon_type: "cmd".into(),
        });
        shells.push(ShellInfo {
            name: "PowerShell".into(),
            path: "powershell.exe".into(),
            icon_type: "powershell".into(),
        });

        if std::path::Path::new("C:\\Program Files\\PowerShell\\7\\pwsh.exe").exists() {
            shells.push(ShellInfo {
                name: "PowerShell 7".into(),
                path: "pwsh.exe".into(),
                icon_type: "powershell".into(),
            });
        }

        #[cfg(target_os = "windows")]
        if let Some(path) = find_git_bash() {
            shells.push(ShellInfo {
                name: "Git Bash".into(),
                path: path.to_string_lossy().into_owned(),
                icon_type: "bash".into(),
            });
        }

        // 检测 WSL 发行版
        if let Ok(wsl_shells) = detect_wsl_distributions() {
            shells.extend(wsl_shells);
        }
    } else {
        let common = ["bash", "zsh", "fish", "sh"];
        for s in common {
            let path = format!("/bin/{}", s);
            let usr_path = format!("/usr/bin/{}", s);
            if std::path::Path::new(&path).exists() {
                shells.push(ShellInfo {
                    name: s.to_uppercase(),
                    path,
                    icon_type: "bash".into(),
                });
            } else if std::path::Path::new(&usr_path).exists() {
                shells.push(ShellInfo {
                    name: s.to_uppercase(),
                    path: usr_path,
                    icon_type: "bash".into(),
                });
            }
        }
    }

    Ok(shells)
}

/// 检测已安装的 WSL 发行版
/// 通过运行 `wsl.exe --list --quiet` 获取发行版列表
fn detect_wsl_distributions() -> Result<Vec<ShellInfo>, String> {
    let output = create_hidden_command("wsl.exe")
        .args(["--list", "--quiet"])
        .output()
        .map_err(|e| format!("无法执行 wsl.exe: {}", e))?;

    if !output.status.success() {
        return Err("wsl.exe 执行失败".to_string());
    }

    // WSL 输出是 UTF-16LE 编码，需要转换
    let stdout = &output.stdout;
    if stdout.is_empty() {
        return Ok(Vec::new());
    }

    // UTF-16LE 解码
    let distributions = decode_wsl_output(stdout);

    Ok(distributions
        .into_iter()
        .filter(|name| !name.is_empty())
        .map(|distro_name| {
            let shell_path = format!("wsl.exe -d {}", distro_name);
            ShellInfo {
                name: format!("WSL: {}", distro_name),
                path: shell_path,
                icon_type: "wsl".into(),
            }
        })
        .collect())
}

/// 解析 WSL --list --quiet 的 UTF-16LE 输出
fn decode_wsl_output(raw: &[u8]) -> Vec<String> {
    // wsl.exe --list --quiet 输出 UTF-16LE 编码
    let utf16: Vec<u16> = raw
        .chunks_exact(2)
        .map(|chunk| u16::from_le_bytes([chunk[0], chunk[1]]))
        .collect();

    let full_text = String::from_utf16_lossy(&utf16);

    full_text
        .lines()
        .map(|line| line.trim().to_string())
        .filter(|line| !line.is_empty())
        .collect()
}

/// 向终端写入数据
#[tauri::command]
pub fn write_to_terminal(
    state: State<'_, AppState>,
    session_id: String,
    data: String,
) -> Result<(), String> {
    let mut sessions = state.local_sessions.lock().unwrap();
    if let Some(session) = sessions.get_mut(&session_id) {
        session
            .writer
            .write_all(data.as_bytes())
            .map_err(|e| e.to_string())?;
        session.writer.flush().map_err(|e| e.to_string())?;
        Ok(())
    } else {
        Err("本地会话不存在".to_string())
    }
}

/// 调整终端大小
#[tauri::command]
pub fn resize_terminal(
    state: State<'_, AppState>,
    session_id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    let sessions = state.local_sessions.lock().unwrap();
    if let Some(session) = sessions.get(&session_id) {
        session
            .master
            .resize(PtySize {
                rows,
                cols,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// 关闭终端会话
#[tauri::command]
pub fn close_terminal(state: State<'_, AppState>, session_id: String) -> Result<(), String> {
    state.local_sessions.lock().unwrap().remove(&session_id);
    Ok(())
}
