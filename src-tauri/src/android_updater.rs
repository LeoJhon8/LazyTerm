use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
use tauri::{AppHandle, Manager, Runtime, State};

const ANDROID_PLUGIN_PACKAGE: &str = "com.lazyterm";
const ANDROID_PLUGIN_CLASS: &str = "AndroidUpdaterPlugin";

pub struct AndroidUpdater<R: Runtime> {
    handle: PluginHandle<R>,
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("android-updater")
        .setup(|app, api| {
            let handle =
                api.register_android_plugin(ANDROID_PLUGIN_PACKAGE, ANDROID_PLUGIN_CLASS)?;
            app.manage(AndroidUpdater { handle });
            Ok(())
        })
        .build()
}

pub async fn select_proxy<R: Runtime>(
    app: &AppHandle<R>,
    url: &str,
    download: bool,
) -> Result<crate::protocol::app_http::AppRoute, String> {
    // Tauri's mobile callback needs a live receiver even after HTTP cancellation.
    // Limit concurrent PAC lookups. Only the lookup may outlive the request.
    static LOOKUPS: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(4);
    let permit = LOOKUPS.acquire().await.map_err(|_| "APP_PROXY_SYSTEM")?;
    let app = app.clone();
    let id = uuid::Uuid::new_v4().to_string();
    let args = serde_json::json!({ "id": id, "url": url, "download": download });
    let (lifetime, cancelled) = tokio::sync::oneshot::channel::<()>();
    let task = tokio::spawn(async move {
        let _permit = permit;
        let plugin = app.state::<AndroidUpdater<R>>();
        let lookup = plugin.handle.run_mobile_plugin_async("selectProxy", args);
        tokio::pin!(lookup);
        let result = tokio::select! {
            biased;
            result = &mut lookup => result,
            _ = cancelled => {
                // Drain both callbacks even if the parent HTTP future has gone away.
                let _ = plugin.handle.run_mobile_plugin_async::<()>(
                    "cancelProxy", serde_json::json!({ "id": id })
                ).await;
                lookup.await
            }
        };
        result.map_err(|err| match err {
            tauri::plugin::mobile::PluginInvokeError::InvokeRejected(e)
                if e.code.as_deref() == Some("APP_REQUEST_TIMEOUT") =>
            {
                "APP_REQUEST_TIMEOUT".into()
            }
            _ => "APP_PROXY_SYSTEM".to_string(),
        })
    });
    let result = task.await.map_err(|_| "APP_PROXY_SYSTEM")?;
    drop(lifetime);
    result
}

#[tauri::command]
pub fn get_android_arch() -> &'static str {
    std::env::consts::ARCH
}

#[tauri::command]
pub async fn install_android_update(
    window: tauri::Window,
    updater: State<'_, AndroidUpdater<tauri::Wry>>,
    state: State<'_, crate::protocol::UpdateDownloadState>,
    id: String,
    url: String,
) -> Result<(), String> {
    // Keep the checked path stable through the Android permission round trip.
    let _access = state.lock_package()?;
    let request = serde_json::json!({
        "path": state.ready_package(&id, &url)?.path.to_string_lossy()
    });
    let invoke = async |command: &str| match updater
        .handle
        .run_mobile_plugin_async::<bool>(command, &request)
        .await
    {
        Ok(true) => Ok(()),
        Ok(false) => Err(state.reject_package(&window, &id)),
        Err(error) => Err(error.to_string()),
    };

    invoke("prepareApk").await?;
    // Permission may have taken minutes. Recheck the file and any newer checksum.
    state.verify_package(&window, &id, &url).await?;
    invoke("installApk").await
}
