//! SFTP 文件传输。远端写入仅限用户发起的上传，包括创建上传所需的目录。
//! 浏览和下载只读远端，取消或失败时也不得删除或重命名远端文件。

mod download;
mod transfer;
mod upload;

pub use download::*;
pub use transfer::*;
pub use upload::*;

use crate::protocol::{sftp_utils, ssh_auth};
use crate::{AppState, SftpFileEntry, SshConnectConfig};
use russh_sftp::client::{error::Error as SftpError, SftpSession};
use russh_sftp::protocol::StatusCode;
use serde::Serialize;
use std::sync::Arc;
use tauri::State;
use uuid::Uuid;

type SshHandle = russh::client::Handle<crate::protocol::ssh_auth::SshClientHandler>;

pub struct SftpBrowserSession {
    _handle: Arc<SshHandle>,
    sftp: SftpSession,
    home_dir: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpBrowserSessionOpenResult {
    session_id: String,
    home_dir: String,
    reused_ssh_connection: bool,
}

async fn create_sftp_connection(handle: Arc<SshHandle>) -> Result<Arc<SftpBrowserSession>, String> {
    let channel = handle
        .channel_open_session()
        .await
        .map_err(|e| format!("打开会话失败: {}", e))?;
    channel
        .request_subsystem(true, "sftp")
        .await
        .map_err(|e| format!("请求 SFTP 子系统失败: {}", e))?;
    let sftp = SftpSession::new(channel.into_stream())
        .await
        .map_err(|e| format!("SFTP 初始化失败: {}", e))?;
    let home_dir = sftp
        .canonicalize(".")
        .await
        .unwrap_or_else(|_| ".".to_string());

    Ok(Arc::new(SftpBrowserSession {
        _handle: handle,
        sftp,
        home_dir,
    }))
}

async fn connect_sftp(config: &SshConnectConfig) -> Result<Arc<SftpBrowserSession>, String> {
    let handle = ssh_auth::connect_and_authenticate(config).await?;
    create_sftp_connection(Arc::new(handle)).await
}

async fn get_browser_session(
    state: &State<'_, AppState>,
    session_id: &str,
) -> Result<Arc<SftpBrowserSession>, String> {
    state
        .sftp_browser_sessions
        .lock()
        .await
        .get(session_id)
        .cloned()
        .ok_or_else(|| "SFTP 会话不存在或已关闭".to_string())
}

#[tauri::command]
pub async fn sftp_open_session(
    state: State<'_, AppState>,
    config: Option<SshConnectConfig>,
    ssh_session_id: Option<String>,
) -> Result<Option<SftpBrowserSessionOpenResult>, String> {
    let existing_handle = if let Some(ssh_session_id) = ssh_session_id.as_deref() {
        state
            .ssh_sessions
            .lock()
            .await
            .get(ssh_session_id)
            .map(|session| Arc::clone(&session.handle))
    } else {
        None
    };

    // Only request credentials for a new transport if the live session cannot be reused.
    let reused = match existing_handle {
        Some(handle) => create_sftp_connection(handle).await.ok(),
        None => None,
    };
    let (connection, reused_ssh_connection) = match (reused, config) {
        (Some(connection), _) => (connection, true),
        (None, Some(config)) => (connect_sftp(&config).await?, false),
        (None, None) => return Ok(None),
    };

    let session_id = Uuid::new_v4().to_string();
    let home_dir = connection.home_dir.clone();
    state
        .sftp_browser_sessions
        .lock()
        .await
        .insert(session_id.clone(), connection);

    Ok(Some(SftpBrowserSessionOpenResult {
        session_id,
        home_dir,
        reused_ssh_connection,
    }))
}

#[tauri::command]
pub async fn sftp_close_session(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<(), String> {
    state.sftp_browser_sessions.lock().await.remove(&session_id);
    Ok(())
}

#[derive(Serialize)]
pub struct DirectoryListing {
    path: String,
    entries: Vec<SftpFileEntry>,
}

#[derive(Serialize)]
pub struct DirectoryError {
    message: String,
    reconnect: bool,
}

impl From<SftpError> for DirectoryError {
    fn from(error: SftpError) -> Self {
        let reconnect = match &error {
            SftpError::Status(status) => matches!(
                status.status_code,
                StatusCode::NoConnection | StatusCode::ConnectionLost
            ),
            SftpError::IO(_) | SftpError::Timeout => true,
            SftpError::UnexpectedBehavior(message) => {
                message.starts_with("SendError:") || message.starts_with("RecvError:")
            }
            _ => false,
        };
        Self { message: error.to_string(), reconnect }
    }
}

async fn canonical_directory(sftp: &SftpSession, path: &str) -> Result<String, SftpError> {
    match sftp.canonicalize(path).await {
        Err(SftpError::Status(status)) if status.status_code == StatusCode::OpUnsupported => {
            Ok(path.to_string())
        }
        result => result,
    }
}

#[tauri::command]
pub async fn sftp_list_dir(
    state: State<'_, AppState>,
    session_id: String,
    path: String,
) -> Result<DirectoryListing, DirectoryError> {
    let connection = get_browser_session(&state, &session_id)
        .await
        .map_err(|message| DirectoryError { message, reconnect: true })?;
    let requested = sftp_utils::resolve_remote_path(&path, &connection.home_dir);
    let path = canonical_directory(&connection.sftp, &requested).await?;
    let mut dir_stream = connection.sftp.read_dir(&path).await?;

    let mut entries = Vec::new();
    while let Some(entry) = dir_stream.next() {
        let name = entry.file_name();

        let stat = entry.metadata();
        entries.push(SftpFileEntry {
            name,
            is_dir: stat.is_dir(),
            size: stat.size.unwrap_or(0),
            modified: stat.mtime.unwrap_or(0) as u64,
        });
    }

    entries.sort_by(|a, b| match (b.is_dir, a.is_dir) {
        (true, false) => std::cmp::Ordering::Greater,
        (false, true) => std::cmp::Ordering::Less,
        _ => a.name.cmp(&b.name),
    });

    Ok(DirectoryListing { path, entries })
}
