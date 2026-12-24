use super::ssh_known_hosts_path;
use crate::logging;
use crate::protocol::ssh_auth;
use crate::{AppState, SshConnectConfig, SshTmuxCapability, SshTmuxSessionInfo};
use russh::ChannelMsg;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Runtime, State};

const TMUX_CHECK_COMMAND: &str =
    "if command -v tmux >/dev/null 2>&1; then tmux -V 2>/dev/null || printf 'tmux'; exit 0; else exit 127; fi";
const TMUX_LIST_COMMAND: &str = "tmux list-sessions -F '#{session_name}|#{session_created}|#{session_activity}|#{session_attached}|#{session_windows}' 2>/dev/null || true";
const TMUX_SESSION_ID_FORMAT: &str = "#{session_name}|#{session_id}";
const PROBE_OUTPUT_LIMIT: usize = 32 * 1024;

pub(super) async fn execute_probe_command(
    handle: &russh::client::Handle<ssh_auth::SshClientHandler>,
    command: &str,
) -> Result<(Option<u32>, String), String> {
    let mut channel = handle
        .channel_open_session()
        .await
        .map_err(|error| format!("打开 SSH 检测通道失败: {error}"))?;
    channel
        .exec(true, command)
        .await
        .map_err(|error| format!("执行 SSH 检测命令失败: {error}"))?;

    tokio::time::timeout(Duration::from_secs(8), async {
        let mut exit_status = None;
        let mut output = Vec::new();
        while let Some(message) = channel.wait().await {
            match message {
                ChannelMsg::Data { data } | ChannelMsg::ExtendedData { data, .. } => {
                    if output.len() < PROBE_OUTPUT_LIMIT {
                        let remaining = PROBE_OUTPUT_LIMIT - output.len();
                        output.extend_from_slice(&data[..data.len().min(remaining)]);
                    }
                }
                ChannelMsg::ExitStatus {
                    exit_status: status,
                } => {
                    exit_status = Some(status);
                }
                // EOF 只表示远端不再发送输出，exit-status 仍可能随后到达。
                // 提前返回会把成功的 tmux kill-session 误判为失败，进而
                // 触发前端的结束失败和 SSH 断线提示。等通道关闭再判断结果；
                // 外层超时仍负责处理远端不关闭通道的情况。
                ChannelMsg::Eof => {}
                ChannelMsg::Close => break,
                _ => {}
            }
        }
        Ok::<_, String>((
            exit_status,
            String::from_utf8_lossy(&output).trim().to_string(),
        ))
    })
    .await
    .map_err(|_| "SSH 检测命令超时".to_string())?
}

pub(super) async fn probe_tmux(
    handle: &russh::client::Handle<ssh_auth::SshClientHandler>,
) -> Result<SshTmuxCapability, String> {
    let (exit_status, output) = execute_probe_command(handle, TMUX_CHECK_COMMAND).await?;
    let available = exit_status == Some(0) || output.to_ascii_lowercase().starts_with("tmux");
    if !available {
        return Ok(SshTmuxCapability {
            available: false,
            version: None,
            sessions: Vec::new(),
        });
    }

    let (_, sessions_output) = execute_probe_command(handle, TMUX_LIST_COMMAND).await?;
    let mut sessions = sessions_output
        .lines()
        .filter_map(|line| {
            let mut fields = line.split('|');
            let name = fields.next()?.trim();
            if !is_valid_tmux_session_name(name) {
                return None;
            }
            Some(SshTmuxSessionInfo {
                name: name.to_string(),
                created_at: fields.next()?.parse().ok()?,
                last_activity_at: fields.next()?.parse().ok()?,
                attached_clients: fields.next()?.parse().ok()?,
                windows: fields.next()?.parse().ok()?,
            })
        })
        .collect::<Vec<_>>();
    sessions.sort_by(|left, right| right.last_activity_at.cmp(&left.last_activity_at));

    Ok(SshTmuxCapability {
        available: true,
        version: (!output.is_empty()).then_some(output),
        sessions,
    })
}

fn is_valid_tmux_session_name(session_name: &str) -> bool {
    !session_name.is_empty()
        && session_name.len() <= 128
        && session_name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-'))
}

pub(super) fn validated_tmux_session_name(config: &SshConnectConfig) -> Result<Option<String>, String> {
    if !config.tmux_persistence {
        return Ok(None);
    }

    let session_name = config
        .tmux_session_name
        .as_deref()
        .ok_or_else(|| "后台会话缺少名称（tmux）".to_string())?;
    if !is_valid_tmux_session_name(session_name) {
        return Err("后台会话名称无效（tmux）".to_string());
    }

    Ok(Some(session_name.to_string()))
}

pub(super) fn tmux_session_reservation_key(config: &SshConnectConfig, tmux_session_name: &str) -> String {
    format!(
        "{}\0{}\0{}\0{}\0{}",
        config.proxy_route.as_deref().unwrap_or_default(),
        config.host.trim().to_ascii_lowercase(),
        config.port,
        config.username,
        tmux_session_name,
    )
}

// 调用方先校验名称。通过完整名称解析 ID，兼容不支持 =name 目标语法的 tmux。
fn tmux_session_id_lookup_command(tmux_session_name: &str) -> String {
    let filter_command = tmux_session_id_filter_command(tmux_session_name);
    format!("tmux list-sessions -F '{TMUX_SESSION_ID_FORMAT}' 2>/dev/null | {filter_command}")
}

fn tmux_session_id_filter_command(tmux_session_name: &str) -> String {
    format!(
        "while IFS='|' read -r name id; do \
         if [ \"$name\" = '{tmux_session_name}' ]; then printf '%s' \"$id\"; break; fi; \
         done"
    )
}

pub(super) fn tmux_attach_command(
    tmux_session_name: &str,
    detach_other_clients: bool,
    attach_only: bool,
) -> String {
    let detach_flag = if detach_other_clients { " -d" } else { "" };
    let lookup_command = tmux_session_id_lookup_command(tmux_session_name);
    let create_command = if attach_only {
        String::new()
    } else {
        format!(
            "if [ -z \"$tmux_session_id\" ]; then \
             tmux new-session -d -s {tmux_session_name} || exit $?; \
             tmux_session_id=$({lookup_command}); \
             fi; "
        )
    };
    format!(
        "tmux_session_id=$({lookup_command}); {create_command}\
         [ -n \"$tmux_session_id\" ] || exit 1; \
         tmux set-option -t \"$tmux_session_id:\" mouse on || exit $?; \
         exec tmux attach-session{detach_flag} -t \"$tmux_session_id\""
    )
}

/// 使用现有已认证连接的独立 channel 检测远端 tmux，不污染可见终端。
#[tauri::command]
pub async fn check_ssh_tmux_capability(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<SshTmuxCapability, String> {
    let handle = {
        let sessions = state.ssh_sessions.lock().await;
        Arc::clone(
            &sessions
                .get(&session_id)
                .ok_or_else(|| "SSH会话不存在".to_string())?
                .handle,
        )
    };

    let capability = probe_tmux(&handle).await?;
    logging::info(
        "SSH/background",
        format!(
            "session {session_id} tmux available={} version={:?}",
            capability.available, capability.version
        ),
    );
    Ok(capability)
}

#[derive(serde::Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum SshTmuxSessionAction {
    List,
    Create { name: String },
    Delete { name: String },
}

/// 使用保存的 SSH 配置管理 tmux 会话，无需建立交互式终端。
#[tauri::command]
pub async fn manage_ssh_tmux_sessions<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    config: SshConnectConfig,
    action: SshTmuxSessionAction,
) -> Result<Option<SshTmuxCapability>, String> {
    match &action {
        SshTmuxSessionAction::Create { name } | SshTmuxSessionAction::Delete { name }
            if !is_valid_tmux_session_name(name) =>
        {
            return Err("后台会话名称无效（tmux）".to_string());
        }
        _ => {}
    }

    let known_hosts_path = ssh_known_hosts_path(&app)?;
    let ready_timeout =
        Duration::from_millis(config.ready_timeout.unwrap_or(30_000).clamp(1_000, 120_000));
    let handle = tokio::time::timeout(
        ready_timeout,
        ssh_auth::connect_and_authenticate_with_known_hosts(&config, known_hosts_path),
    )
    .await
    .map_err(|_| format!("SSH 连接准备超时（{} ms）", ready_timeout.as_millis()))??;

    match action {
        SshTmuxSessionAction::List => return probe_tmux(&handle).await.map(Some),
        SshTmuxSessionAction::Create { name } => {
            let (status, output) =
                execute_probe_command(&handle, &format!("tmux new-session -d -s '{name}'"))
                    .await?;
            match status {
                Some(0) => {}
                Some(127) => return Err("SSH_TMUX_UNAVAILABLE".to_string()),
                _ if !output.is_empty() => return Err(output),
                _ => return Err("SSH_TMUX_CREATE_FAILED".to_string()),
            }
        }
        SshTmuxSessionAction::Delete { name } => {
            let key = tmux_session_reservation_key(&config, &name);
            if !state.ssh_tmux_session_keys.lock().await.insert(key.clone()) {
                return Err("SSH_TMUX_SESSION_IN_USE".to_string());
            }
            let result = kill_tmux_session_by_name(&handle, &name).await;
            state.ssh_tmux_session_keys.lock().await.remove(&key);
            result?;
        }
    }

    match probe_tmux(&handle).await {
        Ok(capability) => Ok(Some(capability)),
        Err(error) => {
            logging::warn("SSH/background", format!("无法刷新 tmux 会话列表: {error}"));
            Ok(None)
        }
    }
}

// Resolve an exact name once, then use the numeric session ID so that a
// prefix match or a concurrent reuse of the old name cannot redirect rename.
async fn rename_tmux_by_id(
    handle: &russh::client::Handle<ssh_auth::SshClientHandler>,
    name: &str,
    new_name: &str,
    expected_created: Option<u64>,
) -> Result<u64, String> {
    let (status, output) = execute_probe_command(
        handle,
        "tmux list-sessions -F '#{session_name}|#{session_id}|#{session_created}'",
    ).await?;
    if status == Some(127) {
        return Err("SSH_TMUX_UNAVAILABLE".into());
    }
    let mut selected = None;
    for line in output.lines() {
        let mut fields = line.rsplitn(3, '|');
        let (Some(created), Some(id), Some(current)) = (fields.next(), fields.next(), fields.next()) else {
            continue;
        };
        if current == new_name {
            return Err("SSH_BACKGROUND_NAME_TAKEN".into());
        }
        if current == name {
            let Some(number) = id.strip_prefix('$').and_then(|n| n.parse::<u64>().ok()) else {
                continue;
            };
            if let Ok(timestamp) = created.parse::<u64>() {
                selected = Some((number, timestamp));
            }
        }
    }
    let (number, created) = selected
        .filter(|(_, t)| status == Some(0) && expected_created.is_none_or(|value| value == *t))
        .ok_or("SSH_BACKGROUND_STALE")?;
    let command = format!("tmux rename-session -t '${number}' -- '{new_name}'");
    let (status, output) = execute_probe_command(handle, &command).await?;
    match status {
        Some(0) => Ok(created),
        _ if output.contains("duplicate session") => Err("SSH_BACKGROUND_NAME_TAKEN".into()),
        _ => Err("SSH_BACKGROUND_RENAME_UNKNOWN".into()),
    }
}

#[tauri::command]
pub async fn rename_ssh_tmux_session<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    session_id: Option<String>,
    config: Option<SshConnectConfig>,
    name: String,
    new_name: String,
    created_at: Option<u64>,
) -> Result<u64, String> {
    if !is_valid_tmux_session_name(&name) || !is_valid_tmux_session_name(&new_name) || name == new_name {
        return Err("SSH_BACKGROUND_INVALID_NAME".into());
    }
    let (handle, prefix) = match (session_id, config) {
        (Some(id), None) => {
            let sessions = state.ssh_sessions.lock().await;
            let session = sessions.get(&id).ok_or("SSH_BACKGROUND_STALE")?;
            (Arc::clone(&session.handle), session.tmux_target_prefix.clone())
        }
        (None, Some(config)) => {
            let path = ssh_known_hosts_path(&app)?;
            let timeout = Duration::from_millis(config.ready_timeout.unwrap_or(30_000).clamp(1_000, 120_000));
            let handle = tokio::time::timeout(timeout,
                ssh_auth::connect_and_authenticate_with_known_hosts(&config, path),
            ).await.map_err(|_| "SSH 连接准备超时")??;
            (Arc::new(handle), tmux_session_reservation_key(&config, ""))
        }
        _ => return Err("SSH_BACKGROUND_STALE".into()),
    };

    let old = format!("{prefix}{name}");
    let new = format!("{prefix}{new_name}");
    let pending = format!("rename\0{old}");
    // Never hold global locks across SSH I/O. Protect both names while a
    // rename is pending, including for sessions attached in another tab.
    let owner = {
        let sessions = state.ssh_sessions.lock().await;
        let mut keys = state.ssh_tmux_session_keys.lock().await;
        let owner = sessions.iter().find_map(|(id, session)| {
            (session.tmux_session_key.as_ref() == Some(&old)).then(|| id.clone())
        });
        if keys.contains(&new) || (owner.is_none() && keys.contains(&old)) || !keys.insert(pending.clone()) {
            return Err("SSH_TMUX_SESSION_IN_USE".into());
        }
        keys.insert(old.clone());
        keys.insert(new.clone());
        owner
    };
    let result = tokio::time::timeout(Duration::from_secs(18),
        rename_tmux_by_id(&handle, &name, &new_name, created_at),
    ).await.unwrap_or_else(|_| Err("SSH_BACKGROUND_RENAME_UNKNOWN".into()));

    let mut sessions = state.ssh_sessions.lock().await;
    let mut keys = state.ssh_tmux_session_keys.lock().await;
    keys.remove(&pending);
    if owner.is_none() {
        keys.remove(&old);
    }
    if result.is_ok() {
        if let Some(session) = owner.as_ref().and_then(|id| sessions.get_mut(id))
            .filter(|session| session.tmux_session_key.as_ref() == Some(&old))
        {
            session.tmux_session_name = Some(new_name);
            session.tmux_session_key = Some(new);
            keys.remove(&old);
            return result;
        }
    }
    keys.remove(&new);
    result
}

/// 退出当前 tmux pane 的浏览模式。用户输入仍由原 PTY 通道发送，避免重复注入。
#[tauri::command]
pub async fn exit_ssh_tmux_copy_mode(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<(), String> {
    let (handle, tmux_session_name) = {
        let sessions = state.ssh_sessions.lock().await;
        let session = sessions
            .get(&session_id)
            .ok_or_else(|| "SSH会话不存在".to_string())?;
        let tmux_session_name = session
            .tmux_session_name
            .clone()
            .ok_or_else(|| "当前 SSH 连接未附着使用 tmux 的后台会话".to_string())?;
        if !is_valid_tmux_session_name(&tmux_session_name) {
            return Err("当前 SSH 连接的 后台会话名称无效（tmux）".to_string());
        }
        (Arc::clone(&session.handle), tmux_session_name)
    };

    let lookup_command = tmux_session_id_lookup_command(&tmux_session_name);
    let command = format!(
        "tmux_session_id=$({lookup_command}); \
         [ -n \"$tmux_session_id\" ] || exit 0; \
         tmux send-keys -t \"$tmux_session_id:\" -X cancel 2>/dev/null || true"
    );
    let (exit_status, output) = execute_probe_command(&handle, &command).await?;
    if matches!(exit_status, Some(status) if status != 0) {
        return Err(if output.is_empty() {
            "退出远端 tmux 浏览模式失败".to_string()
        } else {
            format!("退出远端 tmux 浏览模式失败: {output}")
        });
    }

    Ok(())
}

#[cfg(not(target_os = "ios"))]
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiTmuxPaneSnapshot {
    pane_id: String,
    alternate_screen: bool,
    output: String,
}

/// AI operations are restricted to a pane in this connection's attached session.
#[cfg(not(target_os = "ios"))]
#[tauri::command]
pub async fn ai_ssh_tmux_pane(
    state: State<'_, AppState>,
    session_id: String,
    pane_id: Option<String>,
    action: String,
    data: Option<String>,
) -> Result<AiTmuxPaneSnapshot, String> {
    let (handle, name) = {
        let sessions = state.ssh_sessions.lock().await;
        let session = sessions.get(&session_id).ok_or("SSH session no longer exists")?;
        let name = session.tmux_session_name.clone().ok_or("SSH session is not attached to tmux")?;
        if !is_valid_tmux_session_name(&name) { return Err("Invalid tmux session name".into()); }
        (Arc::clone(&session.handle), name)
    };
    if let Some(pane) = &pane_id {
        if !pane.starts_with('%') || pane.len() < 2 || !pane[1..].bytes().all(|c| c.is_ascii_digit()) {
            return Err("Invalid tmux pane ID".into());
        }
    }
    if action != "read" && pane_id.is_none() { return Err("A bound pane is required".into()); }
    let operation = match action.as_str() {
        "read" => String::new(),
        "send" => {
            let data = data.ok_or("Missing command")?;
            if data.is_empty() || data.len() > 3500 || data.chars().any(|c| c.is_control()) {
                return Err("Invalid command length or control characters".into());
            }
            let quoted = data.replace('\'', "'\\''");
            format!(r#"
                [ "$(tmux display-message -p -t "$pane" '#{{alternate_on}}')" = 0 ] || exit 43
                [ "$(tmux show-options -w -v -t "$pane" synchronize-panes)" != on ] || exit 45
                if [ "$(tmux display-message -p -t "$pane" '#{{pane_in_mode}}')" = 1 ]; then
                    tmux send-keys -t "$pane" -X cancel || exit 44
                fi
                tmux send-keys -t "$pane" -l -- '{quoted}' && tmux send-keys -t "$pane" Enter || exit 44
            "#)
        }
        "interrupt" => r#"
            [ "$(tmux show-options -w -v -t "$pane" synchronize-panes)" != on ] || exit 45
            if [ "$(tmux display-message -p -t "$pane" '#{pane_in_mode}')" = 1 ]; then
                tmux send-keys -t "$pane" -X cancel || exit 44
            fi
            tmux send-keys -t "$pane" C-c || exit 44
        "#.into(),
        _ => return Err("Unsupported tmux action".into()),
    };
    let lookup = tmux_session_id_lookup_command(&name);
    let expected = pane_id.unwrap_or_default();
    // Interrupt may still target the original pane after the user switches panes.
    let check_active = if action == "interrupt" { "" } else { r#"[ "$pane" = "$active" ] || exit 42"# };
    let command = format!(r#"
        sid=$({lookup}); [ -n "$sid" ] || exit 41
        active=$(tmux display-message -p -t "$sid:" '#{{pane_id}}') || exit 41
        pane='{expected}'; [ -n "$pane" ] || pane="$active"
        [ "$(tmux display-message -p -t "$pane" '#{{session_id}}')" = "$sid" ] || exit 41
        {check_active}
        {operation}
        tmux display-message -p -t "$pane" '#{{pane_id}}|#{{alternate_on}}' || exit 41
        captured=$(tmux capture-pane -p -J -t "$pane" -S -200) || exit 41
        printf '%s\n' "$captured" | tail -c 24000
    "#);
    let (status, output) = execute_probe_command(&handle, &command).await?;
    if status != Some(0) {
        return Err(match status {
            Some(42) => "AI_TMUX_PANE_CHANGED",
            Some(43) => "AI_TMUX_INTERACTIVE",
            Some(45) => "AI_TMUX_SYNCHRONIZED",
            _ => "AI_TMUX_UNAVAILABLE",
        }.into());
    }
    let (header, content) = output.split_once('\n').unwrap_or((&output, ""));
    let (pane, alternate) = header.trim().split_once('|').ok_or("Invalid tmux pane metadata")?;
    Ok(AiTmuxPaneSnapshot { pane_id: pane.into(), alternate_screen: alternate == "1", output: content.into() })
}

/// 结束当前 LazyTerm SSH 连接所附着的远端 tmux 会话。
#[tauri::command]
pub async fn kill_ssh_tmux_session(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<(), String> {
    let (handle, tmux_session_name) = {
        let sessions = state.ssh_sessions.lock().await;
        let session = sessions
            .get(&session_id)
            .ok_or_else(|| "SSH会话不存在".to_string())?;
        let tmux_session_name = session
            .tmux_session_name
            .clone()
            .ok_or_else(|| "当前 SSH 连接未附着使用 tmux 的后台会话".to_string())?;
        if !is_valid_tmux_session_name(&tmux_session_name) {
            return Err("当前 SSH 连接的 后台会话名称无效（tmux）".to_string());
        }
        (Arc::clone(&session.handle), tmux_session_name)
    };

    if !kill_tmux_session_by_name(&handle, &tmux_session_name).await? {
        return Err("结束远端后台会话失败（tmux）".to_string());
    }

    logging::info(
        "SSH/background",
        format!("session {session_id} killed tmux session {tmux_session_name}"),
    );
    Ok(())
}

async fn kill_tmux_session_by_name(
    handle: &russh::client::Handle<ssh_auth::SshClientHandler>,
    name: &str,
) -> Result<bool, String> {
    let filter_command = tmux_session_id_filter_command(name);
    let (exit_status, output) = execute_probe_command(
        handle,
        &format!(
            "tmux_sessions=$(LC_ALL=C tmux list-sessions -F '{TMUX_SESSION_ID_FORMAT}' 2>&1) || {{ \
                 status=$?; \
                 case \"$tmux_sessions\" in \
                     'no server running on '*|'error connecting to '*' (No such file or directory)') exit 44 ;; \
                 esac; \
                 printf '%s\\n' \"$tmux_sessions\" >&2; exit \"$status\"; \
             }}; \
             tmux_session_id=$(printf '%s\\n' \"$tmux_sessions\" | {filter_command}); \
             [ -n \"$tmux_session_id\" ] || exit 44; \
             tmux kill-session -t \"$tmux_session_id\""
        ),
    )
    .await?;
    match exit_status {
        Some(0) => Ok(true),
        Some(44) => Ok(false),
        Some(127) => Err("SSH_TMUX_UNAVAILABLE".to_string()),
        _ if !output.is_empty() => Err(output),
        _ => Err("结束远端后台会话失败（tmux）".to_string()),
    }
}
