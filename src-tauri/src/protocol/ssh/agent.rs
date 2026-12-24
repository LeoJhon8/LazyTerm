//! Optional LazyTerm Agent. Probe only on an explicit background session request.
use super::tmux::execute_probe_command;
use crate::AppState;
use russh::{Channel, ChannelMsg};
use std::sync::Arc;
use tauri::State;

pub(super) fn bundled_version() -> &'static str {
    include_str!("../../../native/linux-agent/VERSION").trim()
}

const MARKER: &str = "LAZYTERM_AGENT_V1";
const LAUNCH: &str = r#"if [ -x "$HOME/.local/bin/lazyterm-agent" ]; then a="$HOME/.local/bin/lazyterm-agent"; else a=$(command -v lazyterm-agent) || exit 127; fi; exec "$a" --client"#;

fn valid_id(id: &str) -> bool {
    id.len() == 16
        && id
            .bytes()
            .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
}

fn valid_name(name: &str) -> bool {
    (1..=128).contains(&name.len())
        && name
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-'))
}

#[derive(serde::Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AgentSessionInfo {
    id: String,
    name: Option<String>,
    created_at: Option<u64>,
    last_activity_at: Option<u64>,
    attached_clients: Option<u8>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentListing {
    version: Option<String>,
    bundled_version: &'static str,
    sessions: Vec<AgentSessionInfo>,
}

fn parse_version(line: &str) -> Option<String> {
    let version = line.strip_prefix("VERSION ")?;
    let mut fields = version.split('.');
    for _ in 0..3 {
        let field = fields.next()?;
        if field.parse::<u32>().ok()?.to_string() != field {
            return None;
        }
    }
    fields.next().is_none().then(|| version.to_owned())
}

#[tauri::command]
pub async fn list_ssh_agent_sessions(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<AgentListing, String> {
    let handle = {
        let sessions = state.ssh_sessions.lock().await;
        Arc::clone(
            &sessions
                .get(&session_id)
                .ok_or("SSH_AGENT_DISCONNECTED")?
                .handle,
        )
    };
    probe_agent(&handle).await
}

pub(super) async fn probe_agent(
    handle: &russh::client::Handle<crate::protocol::ssh_auth::SshClientHandler>,
) -> Result<AgentListing, String> {
    // Bound channel creation and the exec request as well as output collection.
    let command = format!("{LAUNCH} list");
    let (status, output) = tokio::time::timeout(
        std::time::Duration::from_secs(10),
        execute_probe_command(handle, &command),
    )
    .await
    .map_err(|_| "SSH_AGENT_PROBE_TIMEOUT")??;
    if status == Some(127) {
        return Err("SSH_AGENT_NOT_INSTALLED".into());
    }
    let mut lines = output.lines();
    if status != Some(0) || !lines.any(|line| line.trim() == MARKER) {
        return Err("SSH_AGENT_UNAVAILABLE".into());
    }
    // A V1 executable predating version metadata starts directly with IDs.
    let mut lines = lines.map(str::trim).peekable();
    let version = lines.peek().and_then(|line| parse_version(line));
    let mut sessions = Vec::<AgentSessionInfo>::new();
    for line in lines {
        if valid_id(line) {
            sessions.push(AgentSessionInfo {
                id: line.into(),
                ..Default::default()
            });
        } else if let Some(fields) = line.strip_prefix("INFO ") {
            let parts: Vec<_> = fields.split_ascii_whitespace().collect();
            if let [id, created, activity, attached] = parts.as_slice() {
                if let Some(item) = sessions.last_mut().filter(|item| item.id == *id) {
                    item.created_at = created.parse().ok();
                    item.last_activity_at = activity.parse().ok();
                    item.attached_clients = attached.parse().ok().filter(|n| *n <= 1);
                }
            }
        } else if let Some((id, name)) = line.strip_prefix("NAME ").and_then(|l| l.split_once(' '))
        {
            if let Some(item) = sessions
                .last_mut()
                .filter(|item| item.id == id && valid_name(name))
            {
                item.name = Some(name.into());
            }
        }
    }
    Ok(AgentListing {
        version,
        bundled_version: bundled_version(),
        sessions,
    })
}

#[derive(serde::Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum AgentAction {
    Create { name: Option<String> },
    Delete { id: String },
    Rename { id: String, name: String },
}

#[cfg(not(target_os = "ios"))]
#[tauri::command]
pub async fn manage_ssh_agent_session<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    state: State<'_, AppState>,
    session_id: Option<String>,
    config: Option<crate::SshConnectConfig>,
    action: AgentAction,
) -> Result<String, String> {
    let command = match &action {
        AgentAction::Create { name: Some(name) } if valid_name(name) => {
            format!("{LAUNCH} new-detached '{name}'")
        }
        AgentAction::Create { name: None } => format!("{LAUNCH} new-detached"),
        AgentAction::Rename { id, name } if valid_id(id) && valid_name(name) => {
            format!("{LAUNCH} rename {id} '{name}'")
        }
        AgentAction::Delete { id } if valid_id(id) => format!("{LAUNCH} kill {id}"),
        _ => return Err("SSH_AGENT_INVALID_REQUEST".into()),
    };
    let handle = match (session_id, config) {
        (Some(id), None) => {
            let sessions = state.ssh_sessions.lock().await;
            Arc::clone(&sessions.get(&id).ok_or("SSH_AGENT_DISCONNECTED")?.handle)
        }
        (None, Some(config)) => {
            let known = super::ssh_known_hosts_path(&app)?;
            let deadline = std::time::Duration::from_millis(
                config.ready_timeout.unwrap_or(30_000).clamp(1_000, 120_000),
            );
            Arc::new(
                tokio::time::timeout(
                    deadline,
                    super::ssh_auth::connect_and_authenticate_with_known_hosts(&config, known),
                )
                .await
                .map_err(|_| "SSH 连接准备超时")??,
            )
        }
        _ => return Err("SSH_AGENT_INVALID_REQUEST".into()),
    };
    let (status, output) = tokio::time::timeout(
        std::time::Duration::from_secs(12),
        execute_probe_command(&handle, &command),
    )
    .await
    .map_err(|_| "SSH_AGENT_RESULT_UNKNOWN")??;
    if status != Some(0) && output.contains("session control unavailable") {
        if let AgentAction::Delete { id } | AgentAction::Rename { id, .. } = &action {
            // A replacement executable can still list an older PTY host without
            // a control socket. Never attach to it or repeat the mutation to check.
            let reason = match probe_agent(&handle).await {
                Ok(listing) => match listing.sessions.iter().find(|item| &item.id == id) {
                    None => "SSH_AGENT_ID_NOT_LISTED",
                    Some(item) if item.attached_clients.is_none() => "SSH_AGENT_NO_CONTROL_INFO",
                    Some(_) => "SSH_AGENT_CONTROL_UNAVAILABLE",
                },
                Err(_) => "SSH_AGENT_CONTROL_UNAVAILABLE",
            };
            return Err(reason.into());
        }
    }
    let renaming = matches!(&action, AgentAction::Rename { .. });
    if status == Some(0) {
        let last = output.lines().last().unwrap_or_default();
        match action {
            AgentAction::Create { .. } => {
                if let Some(id) = last
                    .strip_prefix("LAZYTERM_CREATED ")
                    .filter(|id| valid_id(id))
                {
                    return Ok(id.into());
                }
            }
            AgentAction::Rename { id, name } if last == format!("LAZYTERM_RENAMED {id} {name}") => {
                return Ok(id)
            }
            AgentAction::Delete { id } if last == format!("LAZYTERM_ENDED {id}") => return Ok(id),
            _ => {}
        }
    }
    Err(if status == Some(127) {
        "SSH_AGENT_NOT_INSTALLED"
    } else if output.contains("session name already in use") {
        "SSH_AGENT_NAME_TAKEN"
    } else if renaming && output.contains("session rename unsupported") {
        "SSH_AGENT_RENAME_UNSUPPORTED"
    } else if output.contains("Usage: lazyterm-agent") {
        "SSH_AGENT_UPDATE_REQUIRED"
    } else {
        "SSH_AGENT_RESULT_UNKNOWN"
    }
    .into())
}

// SSH exec success alone doesn't mean the PTY is attached. Consume the agent
// greeting before exposing the session, preserving the first bytes of shell output.
pub(super) async fn open(
    channel: &mut Channel<russh::client::Msg>,
    request: &str,
    name: Option<&str>,
    takeover: bool,
) -> Result<(String, Vec<u8>), String> {
    let command = if request == "new" {
        match name {
            Some(name) if valid_name(name) => format!("{LAUNCH} new '{name}'"),
            Some(_) => return Err("SSH_AGENT_INVALID_NAME".into()),
            None => format!("{LAUNCH} new"),
        }
    } else if valid_id(request) {
        let option = if takeover { " --takeover" } else { "" };
        format!("{LAUNCH} attach {request}{option}")
    } else {
        return Err("SSH_AGENT_INVALID_ID".into());
    };
    channel
        .exec(true, command)
        .await
        .map_err(|_| "SSH_AGENT_OPEN_FAILED")?;
    let mut buffer = Vec::new();
    while let Some(message) = channel.wait().await {
        match message {
            ChannelMsg::Data { data } | ChannelMsg::ExtendedData { data, .. } => {
                buffer.extend_from_slice(&data);
                while let Some(end) = buffer.iter().position(|&c| c == b'\n') {
                    let line = String::from_utf8_lossy(&buffer[..end]);
                    if let Some(id) = line.trim_end().strip_prefix("LAZYTERM_AGENT_V1 ") {
                        if !valid_id(id) || (request != "new" && id != request) {
                            return Err("SSH_AGENT_INVALID_ID".into());
                        }
                        // An idle shell may produce no bytes until the next keystroke.
                        let mut output = format!(
                            "\r\n[{}]\r\n",
                            match name.filter(|v| valid_name(v)) {
                                Some(name) => format!("{name} · {id}"),
                                None => id.to_owned(),
                            }
                        )
                        .into_bytes();
                        output.extend_from_slice(&buffer[end + 1..]);
                        return Ok((id.to_owned(), output));
                    }
                    if line.contains("session name already in use") {
                        return Err("SSH_AGENT_NAME_TAKEN".into());
                    }
                    if line.contains("Usage: lazyterm-agent") {
                        return Err("SSH_AGENT_UPDATE_REQUIRED".into());
                    }
                    if line.contains("session control unavailable") {
                        return Err("SSH_AGENT_CONTROL_UNAVAILABLE".into());
                    }
                    if line.contains("session is already attached") {
                        return Err("SSH_AGENT_BUSY".into());
                    }
                    if line.contains("session not found or already ended") {
                        return Err("SSH_AGENT_MISSING".into());
                    }
                    buffer.drain(..=end);
                }
                if buffer.len() > 8192 {
                    break;
                }
            }
            ChannelMsg::Close | ChannelMsg::Eof | ChannelMsg::ExitStatus { .. } => break,
            _ => {}
        }
    }
    Err("SSH_AGENT_OPEN_FAILED".into())
}
