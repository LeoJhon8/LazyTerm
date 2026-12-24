//! SSH 会话、终端读写与连接生命周期。

mod agent;
#[cfg(not(target_os = "ios"))]
mod agent_install;
mod tmux;
pub use agent::*;
#[cfg(not(target_os = "ios"))]
pub use agent_install::*;
pub use tmux::*;

use super::output_decoder::OutputDecoder;
use crate::logging;
use crate::protocol::ssh_auth;
use crate::{
    AppState, SshConnectConfig, SshControlMsg, SshSessionOpenResult, SshTerminalSession,
};
use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
#[cfg(any(target_os = "android", target_os = "ios"))]
use tauri::Manager;
use tauri::{AppHandle, Emitter, Runtime, State};
use tokio::sync::{mpsc, oneshot};

fn ssh_known_hosts_path<R: Runtime>(app: &AppHandle<R>) -> Result<Option<std::path::PathBuf>, String> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    return app
        .path()
        .app_data_dir()
        .map(|directory| Some(directory.join("ssh").join("known_hosts")))
        .map_err(|error| format!("无法确定应用数据目录: {error}"));

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let _ = app;
        Ok(None)
    }
}

#[cfg(not(target_os = "ios"))]
#[derive(serde::Serialize)]
pub struct BackgroundSessionLists {
    tmux: Result<crate::SshTmuxCapability, String>,
    agent: Result<AgentListing, String>,
}

/// One authentication for an explicit tree refresh, with independent results.
#[cfg(not(target_os = "ios"))]
#[tauri::command]
pub async fn list_ssh_background_sessions<R: Runtime>(
    app: AppHandle<R>,
    config: SshConnectConfig,
) -> Result<BackgroundSessionLists, String> {
    let known_hosts = ssh_known_hosts_path(&app)?;
    let timeout = Duration::from_millis(config.ready_timeout.unwrap_or(30_000).clamp(1_000, 120_000));
    let handle = tokio::time::timeout(
        timeout,
        ssh_auth::connect_and_authenticate_with_known_hosts(&config, known_hosts),
    )
    .await
    .map_err(|_| format!("SSH 连接准备超时（{} ms）", timeout.as_millis()))??;
    // Use consecutive channels for servers limiting concurrent SSH sessions.
    let tmux = tokio::time::timeout(Duration::from_secs(18), tmux::probe_tmux(&handle))
        .await
        .unwrap_or_else(|_| Err("SSH_TMUX_PROBE_TIMEOUT".into()));
    let agent = agent::probe_agent(&handle).await;
    Ok(BackgroundSessionLists { tmux, agent })
}

async fn release_ssh_reservations(
    client_session_keys: &Arc<tokio::sync::Mutex<HashSet<String>>>,
    tmux_session_keys: &Arc<tokio::sync::Mutex<HashSet<String>>>,
    client_session_key: &str,
    tmux_session_key: Option<&str>,
) {
    client_session_keys.lock().await.remove(client_session_key);
    if let Some(tmux_session_key) = tmux_session_key {
        tmux_session_keys.lock().await.remove(tmux_session_key);
    }
}

/// 创建 SSH 会话
#[tauri::command]
pub async fn create_ssh_session<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    session_id: String,
    config: SshConnectConfig,
) -> Result<SshSessionOpenResult, String> {
    logging::info(
        "SSH/connect",
        format!(
            "连接尝试: {}@{}:{} keep_alive={:?} keep_alive_interval={:?}",
            config.username,
            config.host,
            config.port,
            config.keep_alive,
            config.keep_alive_interval,
        ),
    );

    let known_hosts_path = ssh_known_hosts_path(&app)?;
    let requested_tmux_session_name = validated_tmux_session_name(&config)?;
    if config.agent_session.is_some()
        && (cfg!(target_os = "ios") || config.tmux_persistence || !config.background_mode)
    {
        return Err("SSH_AGENT_INVALID_MODE".into());
    }
    // Reserve both providers in the same registry with disjoint keys. New
    // Agent sessions get their immutable ID only after the ready message.
    let agent_key = |id: &str| format!("agent\0{}", tmux_session_reservation_key(&config, id));
    let mut tmux_session_key = requested_tmux_session_name
        .as_deref()
        .map(|name| tmux_session_reservation_key(&config, name))
        .or_else(|| config.agent_session.as_deref().filter(|id| *id != "new").map(agent_key));
    let client_session_key = config
        .client_session_key
        .clone()
        .unwrap_or_else(|| session_id.clone());
    if client_session_key.is_empty()
        || client_session_key.len() > 128
        || !client_session_key
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-'))
    {
        return Err("SSH 逻辑会话标识无效".to_string());
    }
    if !state
        .ssh_client_session_keys
        .lock()
        .await
        .insert(client_session_key.clone())
    {
        return Err("此 LazyTerm SSH 会话已有活动连接".to_string());
    }
    if let Some(tmux_session_key) = tmux_session_key.as_deref() {
        if !state
            .ssh_tmux_session_keys
            .lock()
            .await
            .insert(tmux_session_key.to_string())
        {
            state
                .ssh_client_session_keys
                .lock()
                .await
                .remove(&client_session_key);
            if config.agent_session.is_some() { return Err("SSH_AGENT_BUSY".into()); }
            return Err("该远端后台会话（tmux）已被另一个 LazyTerm 标签页使用".to_string());
        }
    }

    let ready_timeout =
        Duration::from_millis(config.ready_timeout.unwrap_or(30_000).clamp(1_000, 120_000));

    let mut opening_jump = matches!(&config.proxy, Some(crate::types::SshProxy::Jump { .. }));
    let mut agent_create_started = false;
    let readiness_result = tokio::time::timeout(ready_timeout, async {
        // Jump login includes interactive authentication. Keep it inside the
        // session deadline rather than the shorter single-transport limit.
        let transport_timeout = if opening_jump {
            ready_timeout
        } else {
            ready_timeout.min(Duration::from_secs(6))
        };
        let progress = format!("terminal-stage-{session_id}");
        let _ = app.emit(&progress, "transport");
        let mut handle = ssh_auth::connect_transport(
            &config,
            known_hosts_path,
            transport_timeout,
        )
        .await
        .inspect_err(|e| logging::error("SSH/connect", format!("连接失败: {e}")))?;
        opening_jump = false;
        let _ = app.emit(&progress, "authentication");
        ssh_auth::authenticate_ssh(&mut handle, &config)
            .await
            .inspect_err(|e| logging::error("SSH/connect", format!("认证失败: {e}")))?;
        let _ = app.emit(&progress, "session");

        logging::info("SSH/connect", "认证通过，初始化会话通道");

        let tmux_session_name = requested_tmux_session_name.clone();
        let mut tmux_session_restored = false;
        if let Some(tmux_session_name) = tmux_session_name.as_deref() {
            let capability = probe_tmux(&handle).await?;
            let existing_session = capability
                .sessions
                .iter()
                .find(|session| session.name == tmux_session_name);
            if config.tmux_attach_only && existing_session.is_none() {
                return Err("SSH_TMUX_SESSION_NOT_FOUND".to_string());
            }
            if !capability.available {
                return Err("远端未安装 tmux，无法创建后台会话".to_string());
            }
            if !config.tmux_detach_other_clients
                && existing_session.is_some_and(|session| session.attached_clients > 0)
            {
                return Err("该远端后台会话（tmux）已有客户端附着，请稍后重试".to_string());
            }
            tmux_session_restored = existing_session.is_some();
        }
        let mut channel = handle
            .channel_open_session()
            .await
            .map_err(|e| e.to_string())?;
        let initial_cols = config.initial_cols.unwrap_or(80).clamp(40, 400);
        let initial_rows = config.initial_rows.unwrap_or(24).clamp(12, 200);
        channel
            .request_pty(
                true,
                "xterm-256color",
                initial_cols,
                initial_rows,
                0,
                0,
                &[],
            )
            .await
            .map_err(|e| e.to_string())?;
        logging::info(
            "SSH/channel",
            format!("session {session_id} pty ok: {initial_cols}x{initial_rows}"),
        );
        let _ = channel.set_env(false, "TERM_PROGRAM", "LazyTerm").await;
        let _ = channel
            .set_env(false, "TERM_PROGRAM_VERSION", env!("CARGO_PKG_VERSION"))
            .await;
        let _ = channel.set_env(false, "COLORTERM", "truecolor").await;
        let mut agent_session = None;
        if let Some(request) = config.agent_session.as_deref() {
            agent_create_started = request == "new";
            agent_session = Some(agent::open(
                &mut channel, request, config.agent_name.as_deref(), config.tmux_detach_other_clients,
            ).await?);
        } else if let Some(tmux_session_name) = tmux_session_name.as_deref() {
            channel
                .exec(
                    true,
                    tmux_attach_command(
                        tmux_session_name,
                        config.tmux_detach_other_clients,
                        config.tmux_attach_only,
                    ),
                )
                .await
                .map_err(|e| e.to_string())?;
            logging::info(
                "SSH/channel",
                format!(
                    "session {session_id} tmux persistence active with mouse history scrolling: {tmux_session_name}"
                ),
            );
        } else {
            channel
                .request_shell(true)
                .await
                .map_err(|e| e.to_string())?;
            logging::info("SSH/channel", format!("session {session_id} shell ok"));
        }

        Ok::<_, String>((handle, channel, tmux_session_name, tmux_session_restored, agent_session))
    })
    .await;
    let (handle, channel, tmux_session_name, tmux_session_restored, agent_session) = match readiness_result {
        Ok(Ok(result)) => result,
        Ok(Err(error)) => {
            release_ssh_reservations(
                &state.ssh_client_session_keys,
                &state.ssh_tmux_session_keys,
                &client_session_key,
                tmux_session_key.as_deref(),
            )
            .await;
            return Err(error);
        }
        Err(_) => {
            release_ssh_reservations(
                &state.ssh_client_session_keys,
                &state.ssh_tmux_session_keys,
                &client_session_key,
                tmux_session_key.as_deref(),
            )
            .await;
            if agent_create_started {
                return Err("SSH_AGENT_OPEN_FAILED".into());
            }
            if opening_jump {
                return Err(super::ssh_proxy::TIMEOUT.into());
            }
            return Err(format!(
                "SSH 会话就绪超时（{} ms）",
                ready_timeout.as_millis()
            ));
        }
    };
    if let Some((id, _)) = agent_session.as_ref().filter(|_| agent_create_started) {
        let key = agent_key(id);
        if !state.ssh_tmux_session_keys.lock().await.insert(key.clone()) {
            state.ssh_client_session_keys.lock().await.remove(&client_session_key);
            return Err("SSH_AGENT_BUSY".into());
        }
        tmux_session_key = Some(key);
    }
    let handle = Arc::new(handle);

    let (control_tx, mut control_rx) = mpsc::unbounded_channel::<SshControlMsg>();
    let (background_mode_tx, mut background_mode_rx) =
        tokio::sync::watch::channel(config.background_mode && tmux_session_key.is_some());
    let (mut channel_reader, channel_writer) = channel.split();
    let (channel_closed_tx, mut channel_closed_rx) = oneshot::channel::<()>();
    let close_emitted = Arc::new(AtomicBool::new(false));

    state.ssh_sessions.lock().await.insert(
        session_id.clone(),
        SshTerminalSession {
            control_tx,
            background_mode_tx,
            handle: Arc::clone(&handle),
            #[cfg(not(target_os = "ios"))]
            agent_installer: Arc::new(AgentInstaller::new(config.host.clone(), config.port)),
            client_session_key: client_session_key.clone(),
            tmux_target_prefix: tmux_session_reservation_key(&config, ""),
            tmux_session_key,
            tmux_session_name,
        },
    );

    let keepalive_session_id = session_id.clone();
    let keepalive_handle = Arc::clone(&handle);
    tokio::spawn(async move {
        loop {
            let background_mode_enabled = *background_mode_rx.borrow();
            if !background_mode_enabled {
                if background_mode_rx.changed().await.is_err() {
                    break;
                }
                continue;
            }

            tokio::select! {
                changed = background_mode_rx.changed() => {
                    if changed.is_err() {
                        break;
                    }
                }
                _ = tokio::time::sleep(Duration::from_secs(30)) => {
                    if let Err(error) = keepalive_handle.send_ping().await {
                        logging::warn(
                            "SSH/background",
                            format!("session {keepalive_session_id} background ping failed: {error}"),
                        );
                        break;
                    }
                }
            }
        }
        logging::info(
            "SSH/background",
            format!("session {keepalive_session_id} background keeper stopped"),
        );
    });

    let reader_app = app.clone();
    let reader_session_id = session_id.clone();
    let reader_close_emitted = Arc::clone(&close_emitted);
    let reader_sessions = Arc::clone(&state.ssh_sessions);
    let reader_client_session_keys = Arc::clone(&state.ssh_client_session_keys);
    let reader_tmux_session_keys = Arc::clone(&state.ssh_tmux_session_keys);
    let reader_uses_tmux = requested_tmux_session_name.is_some();
    let (agent_session_id, initial_output) = agent_session.unzip();
    let reader_uses_agent = agent_session_id.is_some();
    tokio::spawn(async move {
        let event_name = format!("terminal-data-{reader_session_id}");
        let close_event_name = format!("terminal-close-{reader_session_id}");
        let mut remote_exit_status = None;
        let mut output_decoder = OutputDecoder::default();
        if let Some(bytes) = initial_output {
            let text = output_decoder.push(&bytes);
            if !text.is_empty() {
                let _ = reader_app.emit(&event_name, text);
            }
        }

        let close_reason = loop {
            let message = channel_reader.wait().await;
            if let Some(russh::ChannelMsg::ExtendedData { data, ext }) = &message {
                logging::warn(
                    "SSH/channel",
                    format!(
                        "session {reader_session_id} received extended data: ext={ext} bytes={}",
                        data.len()
                    ),
                );
            }
            match message {
                Some(russh::ChannelMsg::Data { data })
                | Some(russh::ChannelMsg::ExtendedData { data, .. }) => {
                    let text = output_decoder.push(&data);
                    if !text.is_empty() {
                        let _ = reader_app.emit(&event_name, text);
                    }
                }
                Some(russh::ChannelMsg::Eof) => {
                    // OpenSSH can send exit-status after EOF. Bound this wait on broken links.
                    if reader_uses_agent && remote_exit_status.is_none() {
                        let _ = tokio::time::timeout(Duration::from_secs(2), async {
                            while let Some(msg) = channel_reader.wait().await {
                                match msg {
                                    russh::ChannelMsg::ExitStatus { exit_status } => {
                                        remote_exit_status = Some(exit_status);
                                        break;
                                    }
                                    russh::ChannelMsg::Close => break,
                                    _ => {}
                                }
                            }
                        }).await;
                    }
                    logging::warn(
                        "SSH/channel",
                        format!("session {reader_session_id} received EOF"),
                    );
                    break "eof";
                }
                Some(russh::ChannelMsg::Close) => {
                    logging::warn(
                        "SSH/channel",
                        format!("session {reader_session_id} received CLOSE"),
                    );
                    break "close";
                }
                Some(russh::ChannelMsg::ExitStatus { exit_status }) => {
                    remote_exit_status = Some(exit_status);
                    logging::warn(
                        "SSH/channel",
                        format!("session {reader_session_id} received exit-status={exit_status}"),
                    );
                }
                Some(russh::ChannelMsg::ExitSignal {
                    signal_name,
                    core_dumped,
                    error_message,
                    lang_tag,
                }) => {
                    logging::warn(
                        "SSH/channel",
                        format!(
                            "session {reader_session_id} received exit-signal={signal_name:?} core_dumped={core_dumped} lang={lang_tag} message={error_message}"
                        ),
                    );
                }
                Some(other) => {
                    logging::info(
                        "SSH/channel",
                        format!("session {reader_session_id} received channel message: {other:?}"),
                    );
                }
                None => {
                    logging::warn(
                        "SSH/channel",
                        format!("session {reader_session_id} channel wait returned None"),
                    );
                    break "channel-none";
                }
            }
        };

        let remaining_output = output_decoder.finish();
        if !remaining_output.is_empty() {
            let _ = reader_app.emit(&event_name, remaining_output);
        }

        let close_reason = if reader_uses_agent {
            match remote_exit_status {
                Some(42) => "agent-detached".to_string(),
                Some(0) => "agent-ended".to_string(),
                _ => close_reason.to_string(),
            }
        } else if reader_uses_tmux {
            remote_exit_status
                .map(|exit_status| format!("tmux-command-exit-status:{exit_status}"))
                .unwrap_or_else(|| close_reason.to_string())
        } else {
            close_reason.to_string()
        };

        if !reader_close_emitted.swap(true, Ordering::Relaxed) {
            let _ = reader_app.emit(&close_event_name, &close_reason);
        }
        let removed_session = reader_sessions.lock().await.remove(&reader_session_id);
        if let Some(session) = removed_session {
            release_ssh_reservations(
                &reader_client_session_keys,
                &reader_tmux_session_keys,
                &session.client_session_key,
                session.tmux_session_key.as_deref(),
            )
            .await;
        }
        let _ = channel_closed_tx.send(());
    });

    let writer_session_id = session_id.clone();
    let writer_close_emitted = Arc::clone(&close_emitted);
    let writer_sessions = Arc::clone(&state.ssh_sessions);
    let writer_client_session_keys = Arc::clone(&state.ssh_client_session_keys);
    let writer_tmux_session_keys = Arc::clone(&state.ssh_tmux_session_keys);
    tokio::spawn(async move {
        let close_event_name = format!("terminal-close-{writer_session_id}");

        loop {
            tokio::select! {
                _ = &mut channel_closed_rx => {
                    break;
                }
                ctrl = control_rx.recv() => {
                    match ctrl {
                        Some(SshControlMsg::SendData(data)) => {
                            let send_result = tokio::select! {
                                result = channel_writer.data_bytes(data) => result,
                                _ = &mut channel_closed_rx => break,
                            };
                            if let Err(error) = send_result {
                                logging::error(
                                    "SSH/channel",
                                    format!("session {writer_session_id} failed to send data: {error}"),
                                );
                                if !writer_close_emitted.swap(true, Ordering::Relaxed) {
                                    let _ = app.emit(&close_event_name, error.to_string());
                                }
                                let removed_session = writer_sessions.lock().await.remove(&writer_session_id);
                                if let Some(session) = removed_session {
                                    release_ssh_reservations(
                                        &writer_client_session_keys,
                                        &writer_tmux_session_keys,
                                        &session.client_session_key,
                                        session.tmux_session_key.as_deref(),
                                    )
                                    .await;
                                }
                                break;
                            }
                        }
                        Some(SshControlMsg::Resize(cols, rows)) => {
                            if let Err(error) = channel_writer.window_change(cols, rows, 0, 0).await {
                                logging::error(
                                    "SSH/channel",
                                    format!("session {writer_session_id} failed to resize to {cols}x{rows}: {error}"),
                                );
                                if !writer_close_emitted.swap(true, Ordering::Relaxed) {
                                    let _ = app.emit(&close_event_name, error.to_string());
                                }
                                let removed_session = writer_sessions.lock().await.remove(&writer_session_id);
                                if let Some(session) = removed_session {
                                    release_ssh_reservations(
                                        &writer_client_session_keys,
                                        &writer_tmux_session_keys,
                                        &session.client_session_key,
                                        session.tmux_session_key.as_deref(),
                                    )
                                    .await;
                                }
                                break;
                            }
                        }
                        Some(SshControlMsg::Close(closed_tx)) => {
                            logging::info(
                                "SSH/channel",
                                format!("session {writer_session_id} closed by local request"),
                            );
                            if !writer_close_emitted.swap(true, Ordering::Relaxed) {
                                let _ = app.emit(&close_event_name, "local-close");
                            }
                            let _ = channel_writer.close().await;
                            let _ = tokio::time::timeout(
                                Duration::from_secs(3),
                                &mut channel_closed_rx,
                            )
                            .await;
                            let _ = closed_tx.send(());
                            break;
                        }
                        None => {
                            logging::warn(
                                "SSH/channel",
                                format!("session {writer_session_id} control channel closed"),
                            );
                            if !writer_close_emitted.swap(true, Ordering::Relaxed) {
                                let _ = app.emit(&close_event_name, "control-closed");
                            }
                            let _ = channel_writer.close().await;
                            break;
                        }
                    }
                }
            }
        }
    });

    Ok(SshSessionOpenResult {
        session_id,
        tmux_session_restored,
        agent_session_id,
    })
}

/// 向 SSH 会话写入数据
#[tauri::command]
pub async fn write_to_ssh_session(
    state: State<'_, AppState>,
    session_id: String,
    data: String,
) -> Result<(), String> {
    let sessions = state.ssh_sessions.lock().await;
    if let Some(session) = sessions.get(&session_id) {
        session
            .control_tx
            .send(SshControlMsg::SendData(data.into_bytes()))
            .map_err(|e| e.to_string())?;
        Ok(())
    } else {
        Err("SSH会话不存在".to_string())
    }
}

/// 调整 SSH 会话终端大小
#[tauri::command]
pub async fn resize_ssh_session(
    state: State<'_, AppState>,
    session_id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    let sessions = state.ssh_sessions.lock().await;
    if let Some(session) = sessions.get(&session_id) {
        session
            .control_tx
            .send(SshControlMsg::Resize(cols as u32, rows as u32))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// 动态启停 SSH 后台保活。
#[tauri::command]
pub async fn set_ssh_background_mode(
    state: State<'_, AppState>,
    session_id: String,
    enabled: bool,
) -> Result<(), String> {
    let sessions = state.ssh_sessions.lock().await;
    let session = sessions
        .get(&session_id)
        .ok_or_else(|| "SSH会话不存在".to_string())?;
    if enabled && session.tmux_session_key.is_none() {
        return Err("SSH_BACKGROUND_NOT_ATTACHED".to_string());
    }
    session
        .background_mode_tx
        .send(enabled)
        .map_err(|error| error.to_string())?;
    logging::info(
        "SSH/background",
        format!("session {session_id} background mode enabled={enabled}"),
    );
    Ok(())
}

/// 关闭 SSH 会话
#[tauri::command]
pub async fn close_ssh_session(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<(), String> {
    let session = state.ssh_sessions.lock().await.remove(&session_id);
    if let Some(session) = session {
        let client_session_key = session.client_session_key.clone();
        let tmux_session_key = session.tmux_session_key.clone();
        let (closed_tx, closed_rx) = oneshot::channel();
        if session
            .control_tx
            .send(SshControlMsg::Close(closed_tx))
            .is_ok()
        {
            let _ = tokio::time::timeout(Duration::from_secs(5), closed_rx).await;
        }
        release_ssh_reservations(
            &state.ssh_client_session_keys,
            &state.ssh_tmux_session_keys,
            &client_session_key,
            tmux_session_key.as_deref(),
        )
        .await;
    }
    Ok(())
}
