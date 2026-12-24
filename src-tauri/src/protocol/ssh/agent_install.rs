//! Deployment on a separate non-PTY channel of the authenticated connection.
use super::{ssh_auth::SshClientHandler, tmux::execute_probe_command};
use crate::AppState;
use russh::{client::Handle, ChannelMsg};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{sync::Arc, time::Duration};
use tauri::State;
use tokio::{sync::Mutex, time::timeout};

const PROBE: &str = include_str!("agent_probe.sh");
const INSTALL: &str = include_str!("agent_install.sh");
const FAILED: &str = "SSH_AGENT_INSTALL_FAILED";
const UNKNOWN: &str = "SSH_AGENT_INSTALL_UNKNOWN";
const CHANGED: &str = "SSH_AGENT_INSTALL_CHANGED";

pub struct AgentInstaller {
    host: String,
    port: u16,
    pending: Mutex<Option<Pending>>,
}

impl AgentInstaller {
    pub(super) fn new(host: String, port: u16) -> Self {
        Self {
            host,
            port,
            pending: Mutex::new(None),
        }
    }
}

struct Pending {
    token: String,
    fingerprint: String,
    binary: &'static [u8],
    sha256: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentInstallPlan {
    bundled_version: &'static str,
    token: String,
    host: String,
    port: u16,
    arch: String,
    user: String,
    path: String,
    sha256: String,
    existing_sha256: Option<String>,
}

async fn connection(
    state: &AppState,
    id: &str,
) -> Result<(Arc<Handle<SshClientHandler>>, Arc<AgentInstaller>), String> {
    let sessions = state.ssh_sessions.lock().await;
    let session = sessions.get(id).ok_or("SSH_AGENT_DISCONNECTED")?;
    Ok((session.handle.clone(), session.agent_installer.clone()))
}

fn script(body: &str) -> String {
    let source = format!("{PROBE}\n{body}").replace("\r\n", "\n");
    format!("sh -c '{}'", source.replace('\'', "'\\''"))
}

fn install_error(status: u32) -> String {
    match status {
        61 => "SSH_AGENT_UNSUPPORTED_ARCH",
        62 => "SSH_AGENT_UNSAFE_PATH",
        63 => "SSH_AGENT_MISSING_TOOLS",
        64 => CHANGED,
        65 => "SSH_AGENT_HASH_FAILED",
        66 => "SSH_AGENT_INCOMPATIBLE",
        _ => FAILED,
    }
    .into()
}

#[tauri::command]
pub async fn inspect_ssh_agent_install(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<AgentInstallPlan, String> {
    let (handle, installer) = connection(&state, &session_id).await?;
    let mut pending = installer
        .pending
        .try_lock()
        .map_err(|_| "SSH_AGENT_INSTALL_BUSY")?;
    *pending = None;
    let cmd = script(r#"printf '%s\n' "$metadata""#);
    let (status, output) = timeout(
        Duration::from_secs(12),
        execute_probe_command(&handle, &cmd),
    )
    .await
    .map_err(|_| FAILED)??;
    if status != Some(0) {
        return Err(install_error(status.unwrap_or_default()));
    }
    let line = output.lines().last().ok_or(FAILED)?;
    let fields: Vec<_> = line.split('\t').collect();
    let ["LAZYTERM_INSTALL_V1", arch, user, path, old] = fields.as_slice() else {
        return Err(FAILED.into());
    };
    if user.is_empty()
        || !path.starts_with('/')
        || !path.ends_with("/.local/bin/lazyterm-agent")
        || user.chars().chain(path.chars()).any(|c| {
            c.is_control()
                || matches!(c, '\u{fffd}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
        })
        || (*old != "absent" && (old.len() != 64 || !old.bytes().all(|b| b.is_ascii_hexdigit())))
    {
        return Err("SSH_AGENT_UNSAFE_PATH".into());
    }
    let binary: &'static [u8] = match *arch {
        "arm64" => include_bytes!("../../../native/linux-agent/arm64/lazyterm-agent"),
        "armv7hf" => include_bytes!("../../../native/linux-agent/armv7hf/lazyterm-agent"),
        "x86_64" => include_bytes!("../../../native/linux-agent/x86_64/lazyterm-agent"),
        _ => return Err("SSH_AGENT_UNSUPPORTED_ARCH".into()),
    };
    let sha256 = format!("{:x}", Sha256::digest(binary));
    let token = uuid::Uuid::new_v4().to_string();
    *pending = Some(Pending {
        token: token.clone(),
        fingerprint: format!("{:x}", Sha256::digest(line.as_bytes())),
        binary,
        sha256: sha256.clone(),
    });
    Ok(AgentInstallPlan {
        bundled_version: super::agent::bundled_version(),
        token,
        host: installer.host.clone(),
        port: installer.port,
        arch: arch.to_string(),
        user: user.to_string(),
        path: path.to_string(),
        sha256,
        existing_sha256: (*old != "absent").then(|| old.to_string()),
    })
}

#[tauri::command]
pub async fn install_ssh_agent(
    state: State<'_, AppState>,
    session_id: String,
    token: String,
) -> Result<(), String> {
    let (handle, installer) = connection(&state, &session_id).await?;
    // A reconnect gets a different installer. Consume the approval exactly once
    // and hold the session-local lock until the remote command finishes.
    let mut pending = installer
        .pending
        .try_lock()
        .map_err(|_| "SSH_AGENT_INSTALL_BUSY")?;
    if pending.as_ref().map(|p| &p.token) != Some(&token) {
        return Err(CHANGED.into());
    }
    let plan = pending.take().ok_or(CHANGED)?;
    let cmd = script(
        &INSTALL
            .replace("@TARGET@", &plan.fingerprint)
            .replace("@BINARY@", &plan.sha256)
            .replace("@VERSION@", super::agent::bundled_version()),
    );
    let mut channel = timeout(Duration::from_secs(10), handle.channel_open_session())
        .await
        .map_err(|_| FAILED)?
        .map_err(|_| FAILED)?;
    let result = timeout(Duration::from_secs(90), async {
        channel.exec(true, cmd).await.map_err(|_| FAILED)?;
        let mut sent = false;
        let mut installed = false;
        let mut output = Vec::new();
        while let Some(message) = channel.wait().await {
            match message {
                ChannelMsg::Data { data } => {
                    output.extend_from_slice(&data);
                    if output.len() > 32 * 1024 {
                        return Err(if sent { UNKNOWN } else { FAILED }.into());
                    }
                    while let Some(end) = output.iter().position(|&c| c == b'\n') {
                        match &output[..end] {
                            b"LAZYTERM_UPLOAD_READY" if !sent => {
                                channel.data_bytes(plan.binary).await.map_err(|_| UNKNOWN)?;
                                channel.eof().await.map_err(|_| UNKNOWN)?;
                                sent = true;
                            }
                            b"LAZYTERM_INSTALLED" if sent => installed = true,
                            _ => {}
                        }
                        output.drain(..=end);
                    }
                }
                ChannelMsg::ExitStatus { exit_status: 0 } if installed => return Ok(()),
                ChannelMsg::ExitStatus { exit_status: 0 } => return Err(UNKNOWN.into()),
                ChannelMsg::ExitStatus { exit_status } => return Err(install_error(exit_status)),
                ChannelMsg::Failure => return Err(FAILED.into()),
                ChannelMsg::Close => break,
                _ => {}
            }
        }
        Err(UNKNOWN.into())
    })
    .await;
    let _ = timeout(Duration::from_secs(1), channel.close()).await;
    result.map_err(|_| UNKNOWN)?
}
