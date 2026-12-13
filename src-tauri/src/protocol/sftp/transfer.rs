use crate::error::safe_lock;
use crate::types::SftpTransfers;
use crate::AppState;
use serde::Serialize;
use std::sync::Arc;
use std::time::Duration;
use tauri::{ipc::Channel, State};
use tokio::sync::oneshot;
use uuid::Uuid;

const TRANSFER_CANCELLED: &str = "SFTP_TRANSFER_CANCELLED";

pub(super) struct TransferGuard {
    transfer_id: String,
    transfers: SftpTransfers,
}

impl Drop for TransferGuard {
    fn drop(&mut self) {
        if let Ok(mut transfers) = self.transfers.lock() {
            transfers.remove(&self.transfer_id);
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferConflict {
    transfer_id: String,
    request_id: String,
    local_path: String,
    remote_path: String,
    local_symlink: bool,
}

impl TransferGuard {
    pub(super) fn register(state: &AppState, transfer_id: String) -> Result<Self, String> {
        safe_lock(&state.sftp_transfers, |transfers| {
            if transfers.contains_key(&transfer_id) {
                return Err("传输任务已存在".to_string());
            }
            transfers.insert(transfer_id.clone(), Default::default());
            Ok(())
        })
        .map_err(|e| e.to_string())??;
        Ok(Self {
            transfer_id,
            transfers: Arc::clone(&state.sftp_transfers),
        })
    }

    pub(super) fn check_running(&self) -> Result<(), String> {
        let running = safe_lock(&self.transfers, |transfers| {
            transfers
                .get(&self.transfer_id)
                .is_some_and(|task| !task.cancelled)
        })
        .map_err(|e| e.to_string())?;
        if running {
            Ok(())
        } else {
            Err(TRANSFER_CANCELLED.to_string())
        }
    }

    pub(super) async fn confirm_overwrite(
        &self,
        channel: &Channel<TransferConflict>,
        local_path: &str,
        remote_path: &str,
        local_symlink: bool,
    ) -> Result<bool, String> {
        let request_id = Uuid::new_v4().to_string();
        let (sender, receiver) = oneshot::channel();
        safe_lock(&self.transfers, |transfers| {
            let task = transfers
                .get_mut(&self.transfer_id)
                .filter(|task| !task.cancelled)
                .ok_or_else(|| TRANSFER_CANCELLED.to_string())?;
            task.pending_conflict = Some((request_id.clone(), sender));
            Ok::<_, String>(())
        })
        .map_err(|e| e.to_string())??;
        channel
            .send(TransferConflict {
                transfer_id: self.transfer_id.clone(),
                request_id,
                local_path: local_path.to_string(),
                remote_path: remote_path.to_string(),
                local_symlink,
            })
            .map_err(|e| e.to_string())?;

        // A disconnected WebView can no longer answer the prompt.
        let overwrite = tokio::time::timeout(Duration::from_secs(600), receiver)
            .await
            .map_err(|_| "SFTP_CONFLICT_TIMEOUT".to_string())?
            .map_err(|_| TRANSFER_CANCELLED.to_string())?;
        self.check_running()?;
        Ok(overwrite)
    }
}

#[tauri::command]
pub fn resolve_sftp_conflict(
    state: State<'_, AppState>,
    transfer_id: String,
    request_id: String,
    overwrite: bool,
) -> Result<(), String> {
    safe_lock(&state.sftp_transfers, |transfers| {
        let task = transfers
            .get_mut(&transfer_id)
            .ok_or("传输任务不存在或已结束")?;
        let (_, sender) = task
            .pending_conflict
            .take_if(|(id, _)| *id == request_id)
            .ok_or("传输确认已失效")?;
        sender
            .send(overwrite)
            .map_err(|_| TRANSFER_CANCELLED.to_string())
    })
    .map_err(|e| e.to_string())?
}

/// 取消 SFTP 传输
#[tauri::command]
pub fn cancel_sftp_transfer(state: State<'_, AppState>, transfer_id: String) -> Result<(), String> {
    safe_lock(&state.sftp_transfers, |transfers| {
        let task = transfers
            .get_mut(&transfer_id)
            .ok_or("传输任务不存在或已结束")?;
        task.cancelled = true;
        // 丢弃发送端，立即唤醒正在等待用户选择的传输。
        task.pending_conflict = None;
        Ok(())
    })
    .map_err(|e| e.to_string())?
}
