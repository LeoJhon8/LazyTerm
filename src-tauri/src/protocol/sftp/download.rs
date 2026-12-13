use super::transfer::{TransferConflict, TransferGuard};
use super::{canonical_directory, get_browser_session, sftp_utils};
use crate::utils::map_sftp_error;
use crate::{AppState, SftpProgress};
use russh_sftp::client::SftpSession;
use serde::Serialize;
use std::collections::HashSet;
use std::io::ErrorKind;
#[cfg(unix)]
use std::os::unix::fs::{MetadataExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use tauri::{ipc::Channel, State};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

#[derive(Default, Serialize)]
pub struct DownloadResult {
    downloaded: usize,
    skipped: usize,
}

struct DownloadEntry {
    remote_path: String,
    local_path: PathBuf,
    is_dir: bool,
    size: u64,
}

fn child_path(parent: &Path, name: &str) -> Result<PathBuf, String> {
    if name.is_empty() || Path::new(name).file_name() != Some(name.as_ref()) {
        return Err(format!("无法保存文件名: {name}"));
    }
    Ok(parent.join(name))
}

async fn collect_entries(
    sftp: &SftpSession,
    transfer: &TransferGuard,
    remote_path: String,
    local_path: PathBuf,
    ancestors: &mut HashSet<String>,
    files: &mut Vec<DownloadEntry>,
) -> Result<(), String> {
    transfer.check_running()?;
    let metadata = sftp
        .metadata(&remote_path)
        .await
        .map_err(|e| map_sftp_error("读取远程文件信息失败", &e, Some(&remote_path)))?;
    transfer.check_running()?;
    let is_dir = metadata.is_dir();
    files.push(DownloadEntry {
        remote_path: remote_path.clone(),
        local_path: local_path.clone(),
        is_dir,
        size: if is_dir { 0 } else { metadata.size.unwrap_or(0) },
    });
    if !is_dir {
        return Ok(());
    }

    let canonical = canonical_directory(sftp, &remote_path)
        .await
        .map_err(|e| map_sftp_error("解析远程目录失败", &e, Some(&remote_path)))?;
    if !ancestors.insert(canonical.clone()) {
        return Err(format!("远程目录存在循环引用: {remote_path}"));
    }
    transfer.check_running()?;
    let entries = sftp
        .read_dir(&remote_path)
        .await
        .map_err(|e| map_sftp_error("读取远程目录失败", &e, Some(&remote_path)))?;
    for entry in entries {
        transfer.check_running()?;
        let name = entry.file_name();
        if name == "." || name == ".." {
            continue;
        }
        Box::pin(collect_entries(
            sftp,
            transfer,
            format!("{}/{}", remote_path.trim_end_matches('/'), name),
            child_path(&local_path, &name)?,
            ancestors,
            files,
        )).await?;
    }
    ancestors.remove(&canonical);
    Ok(())
}

// Record the directory entry itself, including a symlink rather than its destination.
#[derive(PartialEq, Eq)]
struct DownloadTarget {
    identity: (u64, u64),
    size: u64,
    modified: std::time::SystemTime,
    symlink: bool,
    #[cfg(unix)]
    changed: (i64, i64),
    #[cfg(unix)]
    mode: Option<u32>,
}

fn download_target(path: &Path) -> std::io::Result<DownloadTarget> {
    #[cfg(unix)]
    let (meta, identity) = {
        let meta = std::fs::symlink_metadata(path)?;
        let identity = (meta.dev(), meta.ino());
        (meta, identity)
    };
    #[cfg(windows)]
    let (meta, identity) = {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_FLAG_OPEN_REPARSE_POINT: u32 = 0x0020_0000;
        const FILE_FLAG_BACKUP_SEMANTICS: u32 = 0x0200_0000;
        let file = std::fs::OpenOptions::new()
            .access_mode(0)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_BACKUP_SEMANTICS)
            .open(path)?;
        let info = winapi_util::file::information(&file)?;
        (file.metadata()?, (info.volume_serial_number(), info.file_index()))
    };
    if meta.is_dir() {
        return Err(ErrorKind::IsADirectory.into());
    }
    Ok(DownloadTarget {
        identity,
        size: meta.len(),
        modified: meta.modified()?,
        symlink: meta.is_symlink(),
        #[cfg(unix)]
        changed: (meta.ctime(), meta.ctime_nsec()),
        #[cfg(unix)]
        mode: meta.is_file().then(|| meta.mode() & 0o777),
    })
}

fn create_download_temp(parent: PathBuf, overwrite: bool) -> std::io::Result<tempfile::NamedTempFile> {
    #[cfg(unix)]
    if !overwrite {
        // Match File::create for new files, including the process umask.
        return tempfile::Builder::new()
            .permissions(std::fs::Permissions::from_mode(0o666))
            .tempfile_in(parent);
    }
    #[cfg(not(unix))]
    let _ = overwrite;
    tempfile::NamedTempFile::new_in(parent)
}

async fn persist_download(
    temp: tempfile::TempPath,
    path: &Path,
    expected: Option<DownloadTarget>,
) -> Result<(), String> {
    let path = path.to_owned();
    tokio::task::spawn_blocking(move || {
        let changed = || format!("SFTP_DOWNLOAD_TARGET_CHANGED:{}", path.display());
        let result = if let Some(original) = expected {
            // Recheck immediately before replacement, even if the change happened during the prompt.
            match download_target(&path) {
                Ok(current) if current == original => {}
                Ok(_) => return Err(changed()),
                Err(e) if matches!(e.kind(), ErrorKind::NotFound | ErrorKind::IsADirectory) => {
                    return Err(changed());
                }
                Err(e) => return Err(format!("读取本地文件信息失败: {e} (path={})", path.display())),
            }
            temp.persist(&path)
        } else {
            temp.persist_noclobber(&path)
        };
        result.map_err(|e| {
            if e.error.kind() == ErrorKind::AlreadyExists {
                changed()
            } else {
                format!("保存本地文件失败: {} (path={})", e.error, path.display())
            }
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 只读打开远端文件，将选中的文件和目录内容下载到本地。
#[tauri::command]
pub async fn sftp_download(
    state: State<'_, AppState>,
    session_id: String,
    remote_paths: Vec<String>,
    local_dir: String,
    on_progress: Channel<SftpProgress>,
    transfer_id: String,
    on_conflict: Channel<TransferConflict>,
) -> Result<DownloadResult, String> {
    let mut result = DownloadResult::default();
    if remote_paths.is_empty() {
        return Ok(result);
    }
    let transfer = TransferGuard::register(&state, transfer_id)?;
    let connection = get_browser_session(&state, &session_id).await?;
    let sftp = &connection.sftp;
    let home_dir = &connection.home_dir;
    let mut files = Vec::new();
    let mut ancestors = HashSet::new();
    for remote_path in remote_paths {
        let resolved = sftp_utils::resolve_remote_path(&remote_path, home_dir);
        let name = resolved.trim_end_matches('/').rsplit('/').next().unwrap_or("");
        let path = child_path(Path::new(&local_dir), name)?;
        collect_entries(sftp, &transfer, resolved, path, &mut ancestors, &mut files).await?;
    }

    let mut overall_total: u64 = files.iter().map(|file| file.size).sum();
    let mut overall_received = 0u64;
    let mut last_progress_emit: Option<Instant> = None;
    transfer.check_running()?;
    tokio::fs::create_dir_all(&local_dir)
        .await
        .map_err(|e| format!("创建本地目录失败: {e} (path={local_dir})"))?;
    for item in files {
        transfer.check_running()?;
        let local_path = &item.local_path;
        if item.is_dir {
            tokio::fs::create_dir_all(local_path)
                .await
                .map_err(|e| format!("创建本地目录失败: {e} (path={})", local_path.display()))?;
            continue;
        }

        let local_path_text = local_path.to_string_lossy().into_owned();
        let target_path = local_path.clone();
        let target = tokio::task::spawn_blocking(move || download_target(&target_path))
            .await
            .map_err(|e| e.to_string())?;
        let expected = match target {
            Ok(original) => {
                if !transfer
                    .confirm_overwrite(&on_conflict, &local_path_text, &item.remote_path, original.symlink)
                    .await?
                {
                    result.skipped += 1;
                    overall_total -= item.size;
                    continue;
                }
                Some(original)
            }
            Err(e) if e.kind() == ErrorKind::NotFound => None,
            Err(e) if e.kind() == ErrorKind::IsADirectory => return Err(format!("本地目标是目录: {local_path_text}")),
            Err(e) => return Err(format!("读取本地文件信息失败: {e} (path={local_path_text})")),
        };
        let mut remote_file = sftp
            .open(&item.remote_path)
            .await
            .map_err(|e| map_sftp_error("打开远程文件失败", &e, Some(&item.remote_path)))?;
        let parent = local_path.parent().ok_or("无效的下载目录")?.to_owned();
        let overwrite = expected.is_some();
        let temp = tokio::task::spawn_blocking(move || create_download_temp(parent, overwrite))
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| format!("创建临时文件失败: {e} (path={local_path_text})"))?;
        let (file, temp_path) = temp.into_parts();
        let mut local_file = tokio::fs::File::from_std(file);
        let file_name = local_path.file_name().unwrap_or_default().to_string_lossy().into_owned();
        let mut file_received = 0u64;
        let mut buffer = vec![0u8; 256 * 1024];
        loop {
            transfer.check_running()?;
            let read = remote_file
                .read(&mut buffer)
                .await
                .map_err(|e| map_sftp_error("读取远程文件失败", &e, Some(&item.remote_path)))?;
            if read == 0 {
                break;
            }
            local_file
                .write_all(&buffer[..read])
                .await
                .map_err(|e| format!("写入本地文件失败: {} (path={})", e, local_path.display()))?;
            file_received += read as u64;
            overall_received += read as u64;
            let should_emit = file_received >= item.size
                || (overall_total > 0 && overall_received >= overall_total)
                || last_progress_emit
                    .map(|last| last.elapsed() >= Duration::from_millis(500))
                    .unwrap_or(true);
            if should_emit {
                last_progress_emit = Some(Instant::now());
                let _ = on_progress.send(SftpProgress {
                    file_name: file_name.clone(),
                    file_size: item.size,
                    file_transferred: file_received.min(item.size),
                    overall_total,
                    overall_transferred: overall_received.min(overall_total),
                });
            }
        }
        local_file
            .flush()
            .await
            .map_err(|e| format!("写入本地文件失败: {e} (path={local_path_text})"))?;
        #[cfg(unix)]
        if let Some(mode) = expected.as_ref().and_then(|target| target.mode) {
            local_file
                .set_permissions(std::fs::Permissions::from_mode(mode))
                .await
                .map_err(|e| format!("SFTP_DOWNLOAD_PERMISSIONS_FAILED:{local_path_text} ({e})"))?;
        }
        drop(local_file);
        transfer.check_running()?;
        persist_download(temp_path, local_path, expected).await?;
        result.downloaded += 1;
    }
    Ok(result)
}
