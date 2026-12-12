//! 应用状态模块
//! 包含全局状态 AppState 的定义

#[cfg(not(any(target_os = "android", target_os = "ios")))]
use crate::protocol::NativeRdpSession;
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use crate::protocol::SftpBrowserSession;
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use crate::types::LocalTerminalSession;
use crate::types::{RdpSession, SshTerminalSession, TelnetSession, VncSession};
use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex as StdMutex};
use tokio::sync::Mutex as TokioMutex;

/// 应用全局状态
///
/// 存储所有活跃会话的管理句柄
#[derive(Default)]
pub struct AppState {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    pub local_sessions: Arc<StdMutex<HashMap<String, LocalTerminalSession>>>,
    pub ssh_sessions: Arc<TokioMutex<HashMap<String, SshTerminalSession>>>,
    pub ssh_client_session_keys: Arc<TokioMutex<HashSet<String>>>,
    pub ssh_tmux_session_keys: Arc<TokioMutex<HashSet<String>>>,
    pub rdp_sessions: Arc<StdMutex<HashMap<String, RdpSession>>>,
    pub vnc_sessions: Arc<StdMutex<HashMap<String, VncSession>>>,
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    pub native_rdp_sessions: Arc<StdMutex<HashMap<String, NativeRdpSession>>>,
    pub telnet_sessions: Arc<TokioMutex<HashMap<String, TelnetSession>>>,
    pub sftp_upload_cancellations: Arc<StdMutex<HashMap<String, bool>>>,
    pub sftp_download_cancellations: Arc<StdMutex<HashMap<String, bool>>>,
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    pub sftp_browser_sessions: Arc<TokioMutex<HashMap<String, Arc<SftpBrowserSession>>>>,
}

impl AppState {
    /// 创建新的应用状态实例
    pub fn new() -> Self {
        Self::default()
    }
}
