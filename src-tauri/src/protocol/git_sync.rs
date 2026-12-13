use crate::utils::create_hidden_command;
use std::path::Path;
use std::process::Output;

const CONFIG_FILE: &str = "lazy-term-config.json";

fn git(path: &Path, args: &[&str]) -> Result<Output, String> {
    create_hidden_command("git")
        .args(args)
        .current_dir(path)
        .output()
        .map_err(|e| format!("Failed to execute git {}: {e}", args[0]))
}

fn check_result(command: &str, output: Output) -> Result<(), String> {
    if output.status.success() {
        return Ok(());
    }
    let detail = if output.stderr.is_empty() {
        &output.stdout
    } else {
        &output.stderr
    };
    Err(format!(
        "git {command} failed ({}): {}",
        output.status,
        String::from_utf8_lossy(detail).trim()
    ))
}

#[tauri::command]
pub async fn git_check_repo(path: String) -> Result<bool, String> {
    tokio::task::spawn_blocking(move || {
        let repo = Path::new(&path);
        if !repo.is_dir() {
            return Ok(false);
        }
        let output = git(repo, &["rev-parse", "--is-inside-work-tree"])?;
        Ok(output.status.success() && String::from_utf8_lossy(&output.stdout).trim() == "true")
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn git_commit_and_push(path: String, commit_msg: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let repo = Path::new(&path);
        if !repo.join(CONFIG_FILE).is_file() {
            return Err(format!("{CONFIG_FILE} does not exist"));
        }
        check_result("add", git(repo, &["add", "--", CONFIG_FILE])?)?;
        let diff = git(repo, &["diff", "--cached", "--quiet", "--", CONFIG_FILE])?;
        match diff.status.code() {
            // Retry an earlier failed push even when there is no new commit.
            Some(0) => {}
            Some(1) => check_result(
                "commit",
                git(repo, &["commit", "--only", "-m", &commit_msg, "--", CONFIG_FILE])?,
            )?,
            _ => return check_result("diff", diff),
        }
        check_result("push", git(repo, &["push"])?)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn git_pull(path: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        check_result("pull", git(Path::new(&path), &["pull", "--rebase"])?)
    })
    .await
    .map_err(|e| e.to_string())?
}
