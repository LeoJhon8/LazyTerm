use super::transfer::{TransferConflict, TransferGuard};
use super::{get_browser_session, sftp_utils};
use crate::utils::map_sftp_error;
use crate::{AppState, SftpUploadItem, SftpProgress};
use russh_sftp::client::{fs::File, SftpSession};
use russh_sftp::protocol::OpenFlags;
use serde::Serialize;
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use tauri::State;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpUploadResult {
    skipped_indices: Vec<usize>,
    bytes_sent: u64,
}

impl TransferGuard {
    async fn open_target(
        &self,
        sftp: &SftpSession,
        local_path: &str,
        remote_path: &str,
        on_conflict: &Channel<TransferConflict>,
    ) -> Result<Option<File>, String> {
        self.check_running()?;
        // 独占创建避免目录列表过期或同批次重名时直接截断目标。
        let create_error = match sftp
            .open_with_flags(
                remote_path,
                OpenFlags::WRITE | OpenFlags::CREATE | OpenFlags::EXCLUDE,
            )
            .await
        {
            Ok(file) => return Ok(Some(file)),
            Err(error) => error,
        };

        // SFTP v3 的创建失败可能有多种原因，仅在确认目标文件存在时询问。
        if !matches!(sftp.metadata(remote_path).await, Ok(metadata) if !metadata.is_dir()) {
            return Err(map_sftp_error(
                "创建远程文件失败",
                &create_error,
                Some(remote_path),
            ));
        }
        if !self.confirm_overwrite(on_conflict, local_path, remote_path, false).await? {
            return Ok(None);
        }

        // 只有当前文件收到明确的覆盖确认，才允许截断目标。
        sftp.create(remote_path)
            .await
            .map(Some)
            .map_err(|e| map_sftp_error("写入远程文件失败", &e, Some(remote_path)))
    }
}

/// 多文件 SFTP 上传（带进度）
#[tauri::command]
pub async fn sftp_upload_files(
    state: State<'_, AppState>,
    session_id: String,
    files: Vec<SftpUploadItem>,
    on_progress: Channel<SftpProgress>,
    transfer_id: String,
    on_conflict: Channel<TransferConflict>,
) -> Result<SftpUploadResult, String> {
    let mut result = SftpUploadResult::default();
    if files.is_empty() {
        return Ok(result);
    }

    let upload = TransferGuard::register(&state, transfer_id)?;
    let connection = get_browser_session(&state, &session_id).await?;
    let sftp = &connection.sftp;
    let home_dir = &connection.home_dir;

    let mut file_infos: Vec<(usize, SftpUploadItem, bool, u64, String)> = Vec::new();
    let mut overall_total = 0u64;
    for (index, item) in files.into_iter().enumerate() {
        upload.check_running()?;
        let meta = tokio::fs::metadata(&item.local_path)
            .await
            .map_err(|e| format!("读取本地文件失败: {} (path={})", e, item.local_path))?;
        let is_dir = item.is_dir.unwrap_or(false) || meta.is_dir();
        if is_dir {
            let file_name = sftp_utils::extract_filename(&item.local_path)
                .unwrap_or(&item.local_path)
                .to_string();
            file_infos.push((index, item, true, 0, file_name));
            continue;
        }
        if !meta.is_file() {
            return Err(format!(
                "读取本地文件失败: 不是文件 (path={})",
                item.local_path
            ));
        }
        let size = meta.len();
        overall_total += size;
        let file_name = sftp_utils::extract_filename(&item.local_path)
            .unwrap_or(&item.local_path)
            .to_string();
        file_infos.push((index, item, false, size, file_name));
    }

    let mut last_progress_emit: Option<Instant> = None;
    for (index, item, is_dir, file_size, file_name) in file_infos.into_iter() {
        upload.check_running()?;

        // 使用 sftp_utils 解析远程路径（处理 ~/ 前缀）
        let remote_path_resolved = sftp_utils::resolve_remote_path(&item.remote_path, home_dir);

        if remote_path_resolved.is_empty() {
            return Err("远程路径不能为空。".to_string());
        }

        if is_dir {
            sftp_utils::ensure_remote_dir_path(sftp, &remote_path_resolved)
                .await
                .map_err(|e| map_sftp_error("创建远程目录失败", &e, None))?;
            upload.check_running()?;
            continue;
        }

        // 使用 sftp_utils 确保远程目录存在
        sftp_utils::ensure_remote_dirs(sftp, &remote_path_resolved)
            .await
            .map_err(|e| map_sftp_error("创建远程目录失败", &e, None))?;

        let mut local_file = tokio::fs::File::open(&item.local_path)
            .await
            .map_err(|e| format!("读取本地文件失败: {} (path={})", e, item.local_path))?;

        let Some(mut remote_file) = upload
            .open_target(
                sftp,
                &item.local_path,
                &remote_path_resolved,
                &on_conflict,
            )
            .await?
        else {
            result.skipped_indices.push(index);
            overall_total -= file_size;
            last_progress_emit = None;
            continue;
        };

        let emit_progress = |file_sent: u64, overall_sent: u64| {
            let _ = on_progress.send(SftpProgress {
                file_name: file_name.clone(),
                file_size,
                file_transferred: file_sent.min(file_size),
                overall_total,
                overall_transferred: overall_sent.min(overall_total),
            });
        };
        let mut sent = 0u64;
        let mut buffer = vec![0u8; 256 * 1024];
        loop {
            upload.check_running()?;

            let n = local_file
                .read(&mut buffer)
                .await
                .map_err(|e| format!("读取本地文件失败: {} (path={})", e, item.local_path))?;
            if n == 0 {
                if file_size == 0 {
                    emit_progress(0, result.bytes_sent);
                }
                break;
            }
            remote_file
                .write_all(&buffer[..n])
                .await
                .map_err(|e| map_sftp_error("写入远程文件失败", &e, Some(&remote_path_resolved)))?;
            sent += n as u64;
            result.bytes_sent += n as u64;
            let should_emit_progress = sent >= file_size
                || (overall_total > 0 && result.bytes_sent >= overall_total)
                || last_progress_emit
                    .map(|last| last.elapsed() >= Duration::from_millis(500))
                    .unwrap_or(true);

            if should_emit_progress {
                last_progress_emit = Some(Instant::now());
                emit_progress(sent, result.bytes_sent);
            }
        }
        remote_file
            .shutdown()
            .await
            .map_err(|e| map_sftp_error("关闭远程文件失败", &e, Some(&remote_path_resolved)))?;
        upload.check_running()?;
    }

    Ok(result)
}
