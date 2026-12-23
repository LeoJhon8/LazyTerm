use super::app_http::{AppRequest, AppRoute, TIMEOUT};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs::File;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State, Window};
use tokio::{sync::watch, time::timeout};

const WAIT: Duration = Duration::from_secs(30);
const CANCELLED: &str = "APP_DOWNLOAD_CANCELLED";
const INVALID_PACKAGE: &str = "APP_UPDATE_INVALID";
const CHECKSUM: &str = "APP_APK_CHECKSUM";
const RETRY: &str = "APP_UPDATE_RETRY";
const UPDATE_PREFIX: &str = "LazyTerm_Update_";
const EXPIRES: Duration = Duration::from_secs(7 * 24 * 60 * 60);

pub(crate) struct Package {
    pub path: PathBuf,
    digest: String,
    _lease: File,
}

// Each job owns a unique file. Never clean up another running instance's file.
impl Drop for Package {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.path);
    }
}

#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateDownloadStatus {
    revision: u64,
    downloading: bool,
    download_id: Option<String>,
    #[serde(skip)]
    cancel: Option<watch::Sender<bool>>,
    progress: Option<f64>,
    error: Option<String>,
    downloaded_url: Option<String>,
    #[serde(skip)]
    package: Option<Arc<Package>>,
    #[cfg(target_os = "android")]
    #[serde(skip)]
    checksums: std::collections::HashMap<String, String>,
}

#[derive(Default)]
pub struct UpdateDownloadState {
    status: Mutex<UpdateDownloadStatus>,
    package_access: tokio::sync::Mutex<()>,
}

impl UpdateDownloadStatus {
    fn invalidate(&mut self, window: &Window, code: &str) {
        self.package = None;
        self.downloaded_url = None;
        self.error = Some(code.into());
        self.publish(window);
    }

    fn publish(&mut self, window: &Window) {
        self.revision += 1;
        let _ = window.emit("update-download-status", &*self);
    }
}

#[cfg(target_os = "android")]
#[tauri::command]
pub fn record_update_checksum(
    window: Window,
    state: State<'_, UpdateDownloadState>,
    url: String,
    sha256: String,
) -> Result<(), String> {
    if sha256.len() != 64 || !sha256.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(CHECKSUM.into());
    }
    // This must also run while the installer is awaiting permission.
    let mut status = state.status.lock().map_err(|_| CHECKSUM)?;
    let digest = sha256.to_ascii_lowercase();
    if status.downloaded_url.as_ref() == Some(&url)
        && status.package.as_ref().is_some_and(|p| p.digest != digest)
    {
        status.invalidate(&window, CHECKSUM);
    }
    status.checksums.insert(url, digest);
    Ok(())
}

#[tauri::command]
pub fn get_update_download_status(
    window: Window,
    state: State<'_, UpdateDownloadState>,
) -> Result<UpdateDownloadStatus, String> {
    let mut status = state
        .status
        .lock()
        .map_err(|_| "Failed to read update download status")?;
    if let Some(package) = &status.package {
        match std::fs::symlink_metadata(&package.path) {
            Ok(meta) if meta.is_file() && meta.len() > 0 => {}
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
                // A failed probe must not revoke readiness or delete the file.
                let mut snapshot = status.clone();
                snapshot.error = Some(RETRY.into());
                return Ok(snapshot);
            }
            _ => status.invalidate(&window, INVALID_PACKAGE),
        }
    }
    Ok(status.clone())
}

fn begin_download(
    state: &UpdateDownloadState,
    id: &str,
    window: &Window,
) -> Result<watch::Receiver<bool>, String> {
    let mut status = state
        .status
        .lock()
        .map_err(|_| "Failed to update download status".to_string())?;

    if status.downloading {
        return Err("APP_UPDATE_BUSY".into());
    }

    let (tx, rx) = watch::channel(false);
    status.download_id = Some(id.to_owned());
    status.cancel = Some(tx);
    status.downloading = true;
    status.progress = Some(0.0);
    status.error = None;
    status.downloaded_url = None;
    status.package = None;
    status.publish(window);
    Ok(rx)
}

fn set_download_progress(state: &UpdateDownloadState, window: &Window, progress: f64) {
    if let Ok(mut status) = state.status.lock() {
        // Publish only when the displayed tenth of a percent changes.
        if status
            .progress
            .is_some_and(|last| (last * 10.0).round() == (progress * 10.0).round())
        {
            return;
        }
        status.progress = Some(progress);
        status.publish(window);
    }
}

#[tauri::command]
pub fn cancel_update_download(
    id: String,
    state: State<'_, UpdateDownloadState>,
) -> Result<bool, String> {
    let status = state
        .status
        .lock()
        .map_err(|_| "Failed to cancel update download")?;
    match &status.cancel {
        Some(tx) if status.download_id.as_ref() == Some(&id) => {
            tx.send_replace(true);
            Ok(true)
        }
        _ => Ok(false),
    }
}

// Partial files are never visible at the path used by the installer.
struct PartialDownload(PathBuf);
impl Drop for PartialDownload {
    fn drop(&mut self) {
        if let Err(error) = std::fs::remove_file(&self.0) {
            if error.kind() != std::io::ErrorKind::NotFound {
                log::warn!("Could not remove partial update: {error}");
            }
        }
    }
}

#[tauri::command]
pub async fn download_update(
    url: String,
    route: AppRoute,
    window: Window,
    state: State<'_, UpdateDownloadState>,
) -> Result<UpdateDownloadStatus, String> {
    let _access = state.lock_package()?;
    let id = uuid::Uuid::new_v4().to_string();
    let dir = update_dir(window.app_handle())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let destination = dir.join(format!("{UPDATE_PREFIX}{id}.{}", package_extension()?));
    let mut cancel = begin_download(&state, &id, &window)?;
    let partial = PartialDownload(destination.with_extension("part"));
    let request = AppRequest::download(url.clone(), route);
    let result = tokio::select! {
        biased;
        _ = cancel.changed() => Err(CANCELLED.to_string()),
        result = download_update_inner(request, &window, &state, &partial) => result,
    };
    let mut status = state
        .status
        .lock()
        .map_err(|_| "Failed to update download status")?;
    let result = if *cancel.borrow() {
        Err(CANCELLED.to_string())
    } else {
        result.and_then(|(digest, lease)| {
            #[cfg(target_os = "android")]
            if status
                .checksums
                .get(&url)
                .is_some_and(|expected| expected != &digest)
            {
                return Err(CHECKSUM.into());
            }
            std::fs::rename(&partial.0, &destination).map_err(|e| e.to_string())?;
            Ok((digest, lease))
        })
    };
    drop(partial);
    status.downloading = false;
    status.cancel = None;
    status.progress = None;
    match result {
        Err(error) => status.error = Some(error),
        Ok((digest, lease)) => {
            status.downloaded_url = Some(url);
            status.package = Some(Arc::new(Package {
                path: destination,
                digest,
                _lease: lease,
            }));
        }
    }
    status.publish(&window);
    Ok(status.clone())
}

async fn download_update_inner(
    request: AppRequest,
    window: &Window,
    state: &UpdateDownloadState,
    partial: &PartialDownload,
) -> Result<(String, File), String> {
    let mut reply = timeout(WAIT, request.send(window.app_handle(), true))
        .await
        .map_err(|_| TIMEOUT)??;
    let res = &mut reply.response;
    if res.status() == reqwest::StatusCode::PARTIAL_CONTENT
        || res.headers().contains_key(reqwest::header::CONTENT_RANGE)
    {
        return Err("APP_DOWNLOAD_INCOMPLETE".into());
    }
    if res.status() != reqwest::StatusCode::OK {
        return Err(format!(
            "HTTP Error when downloading update: {}",
            res.status()
        ));
    }

    if res
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split(';').next())
        .is_some_and(|mime| {
            mime.trim().eq_ignore_ascii_case("text/html")
                || mime.trim().eq_ignore_ascii_case("application/xhtml+xml")
        })
    {
        return Err(INVALID_PACKAGE.into());
    }
    let total_size = res.content_length().or_else(|| {
        res.headers()
            .get(reqwest::header::CONTENT_LENGTH)?
            .to_str()
            .ok()?
            .parse::<u64>()
            .ok()
    });

    let mut file =
        File::create_new(&partial.0).map_err(|e| format!("Failed to create temp file: {e}"))?;
    #[cfg(unix)]
    lock_update(&file).map_err(|_| RETRY)?;
    let mut downloaded = 0_u64;

    let mut hasher = Sha256::new();

    while let Some(chunk) = timeout(WAIT, res.chunk())
        .await
        .map_err(|_| TIMEOUT)?
        .map_err(|_| reply.request_error)?
    {
        file.write_all(&chunk)
            .map_err(|e| format!("Disk write error: {}", e))?;

        hasher.update(&chunk);

        downloaded += chunk.len() as u64;
        if let Some(size) = total_size.filter(|size| *size > 0) {
            let progress = downloaded as f64 / size as f64 * 100.0;
            set_download_progress(state, window, progress.min(100.0));
        }
    }

    if downloaded == 0 || total_size.is_some_and(|size| downloaded != size) {
        return Err("APP_DOWNLOAD_INCOMPLETE".into());
    }

    // Explicitly flush and drop file handle so installer can execute safely
    file.flush().map_err(|e| e.to_string())?;
    drop(file);

    // A gateway can return an HTML login page with HTTP 200 and a generic MIME.
    let mut prefix = [0; 512];
    let mut input = File::open(&partial.0).map_err(|_| RETRY)?;
    #[cfg(unix)]
    lock_update(&input).map_err(|_| RETRY)?;
    let n = downloaded.min(prefix.len() as u64) as usize;
    input.read_exact(&mut prefix[..n]).map_err(|_| RETRY)?;
    let bytes = &prefix[..n];
    let text = bytes
        .strip_prefix(&[0xef, 0xbb, 0xbf])
        .unwrap_or(bytes)
        .trim_ascii_start();
    if text.starts_with(b"<")
        || (cfg!(target_os = "windows") && !bytes.starts_with(b"MZ"))
        || (cfg!(target_os = "android") && !bytes.starts_with(b"PK\x03\x04"))
    {
        return Err(INVALID_PACKAGE.into());
    }

    Ok((format!("{:x}", hasher.finalize()), input))
}

fn update_dir(app: &AppHandle) -> Result<PathBuf, String> {
    #[cfg(target_os = "android")]
    let root = app.path().app_cache_dir().map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "android"))]
    let root = std::env::temp_dir().join(&app.config().identifier);
    Ok(root.join("updates"))
}

fn package_extension() -> Result<&'static str, String> {
    if cfg!(target_os = "windows") {
        Ok("exe")
    } else if cfg!(target_os = "macos") {
        Ok("dmg")
    } else if cfg!(target_os = "android") {
        Ok("apk")
    } else {
        Err("Unsupported OS for auto update".into())
    }
}

#[cfg(unix)]
fn lock_update(file: &File) -> std::io::Result<()> {
    rustix::fs::flock(file, rustix::fs::FlockOperation::NonBlockingLockShared)?;
    Ok(())
}

fn is_link(metadata: &std::fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        // Also skip directory junctions and other reparse points.
        metadata.file_attributes() & 0x400 != 0
    }
    #[cfg(not(windows))]
    metadata.is_symlink()
}

fn expired(metadata: &std::fs::Metadata) -> bool {
    metadata.is_file()
        && !is_link(metadata)
        && metadata
            .modified()
            .ok()
            .and_then(|t| t.elapsed().ok())
            .is_some_and(|age| age >= EXPIRES)
}

fn is_update_file(path: &Path, extension: &str) -> bool {
    let Some((id, ext)) = path
        .file_name()
        .and_then(|name| name.to_str())
        .and_then(|name| name.strip_prefix(UPDATE_PREFIX))
        .and_then(|s| s.split_once('.'))
    else {
        return false;
    };
    (ext == "part" || ext == extension)
        && uuid::Uuid::parse_str(id).is_ok_and(|u| u.get_version_num() == 4 && u.to_string() == id)
}

fn cleanup_candidate(path: &Path, extension: &str) -> std::io::Result<()> {
    if !is_update_file(path, extension) || !expired(&std::fs::symlink_metadata(path)?) {
        return Ok(());
    }

    let mut options = File::options();
    options.read(true);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        // Allow deletion, but refuse to open alongside any active reader or writer.
        options.share_mode(0x4).custom_flags(0x00200000);
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(
            (rustix::fs::OFlags::NOFOLLOW | rustix::fs::OFlags::NONBLOCK).bits() as i32,
        );
    }
    let guard = options.open(path)?;
    #[cfg(unix)]
    rustix::fs::flock(&guard, rustix::fs::FlockOperation::NonBlockingLockExclusive)?;
    if expired(&guard.metadata()?) && expired(&std::fs::symlink_metadata(path)?) {
        std::fs::remove_file(path)?;
    }
    Ok(())
}

// A successful desktop handoff exits without running Drop. Sweep only expired,
// unlocked jobs in this app's directory. Never descend into child directories.
pub fn cleanup_expired_updates(app: &AppHandle) {
    let (Ok(dir), Ok(ext)) = (update_dir(app), package_extension()) else {
        return;
    };
    for p in [dir.parent(), Some(dir.as_path())].into_iter().flatten() {
        if !std::fs::symlink_metadata(p).is_ok_and(|m| m.is_dir() && !is_link(&m)) {
            return;
        }
    }
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let _ = cleanup_candidate(&entry.path(), ext);
        }
    }
}

impl UpdateDownloadState {
    pub(crate) fn lock_package(&self) -> Result<tokio::sync::MutexGuard<'_, ()>, &'static str> {
        self.package_access
            .try_lock()
            .map_err(|_| "APP_UPDATE_BUSY")
    }

    fn package_status(
        &self,
        id: &str,
    ) -> Result<MutexGuard<'_, UpdateDownloadStatus>, &'static str> {
        let status = self.status.lock().map_err(|_| INVALID_PACKAGE)?;
        if status.download_id.as_deref() != Some(id) {
            return Err(INVALID_PACKAGE);
        }
        if status.error.as_deref() == Some(CHECKSUM) {
            return Err(CHECKSUM);
        }
        Ok(status)
    }

    pub(crate) fn ready_package(&self, id: &str, url: &str) -> Result<Arc<Package>, String> {
        let status = self.package_status(id)?;
        status
            .package
            .as_ref()
            .filter(|_| status.downloaded_url.as_deref() == Some(url))
            .cloned()
            .ok_or_else(|| INVALID_PACKAGE.into())
    }

    pub(crate) fn reject_package(&self, window: &Window, id: &str) -> String {
        match self.package_status(id) {
            Err(code) => return code.into(),
            Ok(mut status) if status.package.is_some() => {
                status.invalidate(window, INVALID_PACKAGE)
            }
            Ok(_) => {}
        }
        INVALID_PACKAGE.into()
    }

    pub(crate) async fn verify_package(
        &self,
        window: &Window,
        id: &str,
        url: &str,
    ) -> Result<Arc<Package>, String> {
        let package = self.ready_package(id, url)?;
        let valid = tokio::task::spawn_blocking(move || -> std::io::Result<bool> {
            if !std::fs::symlink_metadata(&package.path)?.is_file() {
                return Ok(false);
            }
            let mut file = File::open(&package.path)?;
            let mut hash = Sha256::new();
            std::io::copy(&mut file, &mut hash)?;
            Ok(format!("{:x}", hash.finalize()) == package.digest)
        })
        .await;
        match valid.map_err(|_| RETRY)? {
            // A manifest may have invalidated this package while hashing it.
            Ok(true) => self.ready_package(id, url),
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(RETRY.into()),
            _ => Err(self.reject_package(window, id)),
        }
    }
}

#[cfg(target_os = "macos")]
async fn open_disk_image(
    state: &UpdateDownloadState,
    window: &Window,
    id: &str,
    path: &Path,
) -> Result<(), String> {
    use std::io::{Seek, SeekFrom};
    use std::process::Stdio;
    use tokio::process::Command;

    // Release DMGs use UDIF. Reject non-images before asking macOS to open them.
    let mut file = File::open(path).map_err(|_| RETRY)?;
    if file.metadata().map_err(|_| RETRY)?.len() < 512 {
        return Err(state.reject_package(window, id));
    }
    file.seek(SeekFrom::End(-512)).map_err(|_| RETRY)?;
    let mut signature = [0; 4];
    file.read_exact(&mut signature).map_err(|_| RETRY)?;
    if &signature != b"koly" {
        return Err(state.reject_package(window, id));
    }
    let result = timeout(
        Duration::from_secs(120),
        Command::new("/usr/bin/hdiutil")
            .arg("verify")
            .arg(path)
            .env("LC_ALL", "C")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            .output(),
    )
    .await
    .map_err(|_| "APP_DMG_VERIFY")?
    .map_err(|_| RETRY)?;
    if !result.status.success() {
        let error = String::from_utf8_lossy(&result.stderr).to_ascii_lowercase();
        if [
            "checksum mismatch",
            "invalid checksum",
            "image not recognized",
            "corrupt image",
            "no such file",
        ]
        .iter()
        .any(|reason| error.contains(*reason))
        {
            return Err(state.reject_package(window, id));
        }
        return Err("APP_DMG_VERIFY".into());
    }
    let opened = timeout(
        Duration::from_secs(30),
        Command::new("/usr/bin/open")
            .arg(path)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .status(),
    )
    .await
    .map_err(|_| "APP_DMG_OPEN")?;
    if !opened.is_ok_and(|status| status.success()) {
        return Err("APP_DMG_OPEN".into());
    }
    Ok(())
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
pub async fn install_update(
    window: Window,
    state: State<'_, UpdateDownloadState>,
    id: String,
    url: String,
) -> Result<(), String> {
    let _access = state.lock_package()?;
    let package = state.verify_package(&window, &id, &url).await?;
    let temp_path = &package.path;

    log::info!("Starting update installer from {:?}", temp_path);

    // Launch installer
    #[cfg(target_os = "windows")]
    crate::utils::create_hidden_command(temp_path)
        .spawn()
        .map_err(|e| match e.raw_os_error() {
            Some(2 | 3 | 193 | 216) => state.reject_package(&window, &id),
            _ => format!("Failed to start installer: {e}"),
        })?;

    #[cfg(target_os = "macos")]
    open_disk_image(&state, &window, &id, temp_path).await?;

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    return Err("Unsupported OS for auto update".to_string());

    // Slight delay to ensure spawn finishes resolving
    tokio::time::sleep(Duration::from_millis(500)).await;

    log::info!("Exiting application for update...");
    std::process::exit(0);
}
