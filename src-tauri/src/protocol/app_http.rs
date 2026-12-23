//! HTTP over the same SOCKS5 and CONNECT handshakes as SSH. The origin TLS
//! handshake always runs inside the tunnel, with normal certificate verification.
use super::ssh_proxy::{self, Tunnel};
use crate::types::ProxyAuth;
use base64::{engine::general_purpose::STANDARD, Engine};
use http_body_util::Full;
use hyper::{body::Bytes, client::conn::http1, header, Request};
use hyper_util::rt::TokioIo;
use reqwest::{Response, Url};
use serde::{Deserialize, Serialize};
use std::{path::PathBuf, sync::Arc, time::Duration};
use tauri::{AppHandle, Manager, Webview};
use tokio::{
    net::TcpStream,
    sync::{mpsc, oneshot, Mutex},
    time::timeout,
};

const INVALID: &str = "APP_PROXY_INVALID";
const AUTH: &str = "APP_PROXY_AUTH";
const REQUEST: &str = "APP_REQUEST_FAILED";
const PROXY_REQUEST: &str = "APP_PROXY_REQUEST";
const UNREACHABLE: &str = "APP_PROXY_UNREACHABLE";
pub(super) const TIMEOUT: &str = "APP_REQUEST_TIMEOUT";

// Direct and desktop system requests previously used the HTTP plugin. Keep
// its persistent cookie format and scope without keeping a second request table.
pub struct AppCookies {
    jar: Arc<std::sync::Mutex<cookie_store::CookieStore>>,
    save: mpsc::Sender<()>,
}

impl AppCookies {
    pub fn load(dir: PathBuf) -> std::io::Result<Arc<Self>> {
        std::fs::create_dir_all(&dir)?;
        let path = dir.join(".cookies");
        let file = std::fs::File::options()
            .create(true)
            .append(true)
            .read(true)
            .open(&path)?;
        let jar =
            cookie_store::serde::json::load(std::io::BufReader::new(file)).unwrap_or_default();
        let jar = Arc::new(std::sync::Mutex::new(jar));
        let store = jar.clone();
        // A single writer coalesces notifications and always takes the latest snapshot.
        let (save, mut pending) = mpsc::channel(1);
        tauri::async_runtime::spawn(async move {
            while pending.recv().await.is_some() {
                let snapshot = match store.lock() {
                    Ok(jar) => jar.clone(),
                    Err(_) => break,
                };
                let mut bytes = Vec::new();
                if cookie_store::serde::json::save(&snapshot, &mut bytes).is_ok() {
                    let _ = tokio::fs::write(&path, bytes).await;
                }
            }
        });
        Ok(Arc::new(Self { jar, save }))
    }
}

impl reqwest::cookie::CookieStore for AppCookies {
    fn set_cookies(&self, headers: &mut dyn Iterator<Item = &header::HeaderValue>, url: &Url) {
        let Ok(mut jar) = self.jar.lock() else { return };
        jar.store_response_cookies(
            headers.filter_map(|h| {
                cookie_store::RawCookie::parse(h.to_str().ok()?)
                    .ok()
                    .map(|c| c.into_owned())
            }),
            url,
        );
        drop(jar);
        let _ = self.save.try_send(());
    }

    fn cookies(&self, url: &Url) -> Option<header::HeaderValue> {
        let jar = self.jar.lock().ok()?;
        let value = jar
            .get_request_values(url)
            .map(|(key, val)| format!("{key}={val}"))
            .collect::<Vec<_>>()
            .join("; ");
        if value.is_empty() {
            None
        } else {
            header::HeaderValue::from_str(&value).ok()
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ProxyKind {
    Http,
    Socks5,
}

#[derive(Deserialize)]
#[serde(tag = "mode", rename_all = "lowercase", deny_unknown_fields)]
pub enum AppRoute {
    System,
    Direct,
    Proxy {
        kind: ProxyKind,
        host: String,
        port: u16,
        auth: Option<ProxyAuth>,
    },
}

#[derive(Deserialize)]
pub struct AppRequest {
    url: String,
    route: AppRoute,
    accept: String,
    authorization: Option<String>,
    body: Option<String>,
    #[serde(skip)]
    origin: Option<String>,
}

// Dropping a pending request or an unread response must stop the HTTP driver too.
struct Driver(tokio::task::AbortHandle);

impl Drop for Driver {
    fn drop(&mut self) {
        self.0.abort();
    }
}

pub(super) struct Reply {
    pub response: Response,
    pub request_error: &'static str,
    _driver: Option<Driver>,
}

#[cfg(not(target_os = "android"))]
async fn secure(stream: Tunnel, host: &str) -> Result<Tunnel, String> {
    let connector = tokio_native_tls::native_tls::TlsConnector::new().map_err(|_| PROXY_REQUEST)?;
    tokio_native_tls::TlsConnector::from(connector)
        .connect(host, stream)
        .await
        .map(|tls| Box::new(tls) as Tunnel)
        .map_err(|_| PROXY_REQUEST.into())
}

#[cfg(target_os = "android")]
async fn secure(stream: Tunnel, host: &str) -> Result<Tunnel, String> {
    use tokio_rustls::{
        rustls::{pki_types::ServerName, ClientConfig, RootCertStore},
        TlsConnector,
    };
    let roots = RootCertStore::from_iter(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    let config = ClientConfig::builder()
        .with_root_certificates(roots)
        .with_no_client_auth();
    let name = ServerName::try_from(host.to_owned()).map_err(|_| REQUEST)?;
    TlsConnector::from(std::sync::Arc::new(config))
        .connect(name, stream)
        .await
        .map(|tls| Box::new(tls) as Tunnel)
        .map_err(|_| PROXY_REQUEST.into())
}

fn handshake_error(reason: String) -> String {
    match reason.split(':').next().unwrap_or_default() {
        ssh_proxy::AUTH => AUTH,
        ssh_proxy::UNREACHABLE => UNREACHABLE,
        ssh_proxy::TARGET => "APP_PROXY_TARGET",
        ssh_proxy::FORWARD => "APP_PROXY_FORWARD",
        ssh_proxy::PROTOCOL => "APP_PROXY_PROTOCOL",
        _ => INVALID,
    }
    .into()
}

async fn send_proxy(route: &AppRoute, url: &Url, request: &AppRequest) -> Result<Reply, String> {
    let AppRoute::Proxy {
        kind,
        host,
        port,
        auth,
    } = route
    else {
        return Err(INVALID.into());
    };
    if *port == 0 || host.is_empty() {
        return Err(INVALID.into());
    }
    let target = url.host_str().ok_or(REQUEST)?.trim_matches(['[', ']']);
    let target_port = url.port_or_known_default().ok_or(REQUEST)?;
    if target.is_empty() || target.len() > 255 || target_port == 0 {
        return Err(REQUEST.into());
    }
    let tls = url.scheme() == "https";
    let forward_http = !tls && matches!(kind, ProxyKind::Http);
    // Bound tunnel establishment without imposing a first-token deadline on AI.
    let stream = timeout(Duration::from_secs(30), async {
        let mut socket = TcpStream::connect((host.trim_matches(['[', ']']), *port))
            .await
            .map_err(|_| UNREACHABLE)?;
        let stream: Tunnel = match kind {
            ProxyKind::Socks5 => {
                ssh_proxy::socks5(&mut socket, target, target_port, auth.as_ref())
                    .await
                    .map_err(handshake_error)?;
                Box::new(socket)
            }
            ProxyKind::Http if tls => {
                ssh_proxy::http_connect(socket, target, target_port, auth.as_ref())
                    .await
                    .map_err(handshake_error)?
            }
            ProxyKind::Http => Box::new(socket),
        };
        let stream = if tls {
            secure(stream, target).await?
        } else {
            stream
        };
        Ok::<Tunnel, String>(stream)
    })
    .await
    .map_err(|_| TIMEOUT)??;
    let (mut sender, connection) = http1::handshake(TokioIo::new(stream))
        .await
        .map_err(|_| PROXY_REQUEST)?;
    let driver = Driver(tokio::spawn(connection).abort_handle());
    let mut builder = Request::builder()
        .uri(if forward_http {
            url.as_str()
        } else {
            &url[url::Position::BeforePath..]
        })
        .header(
            header::HOST,
            &url[url::Position::BeforeHost..url::Position::AfterPort],
        )
        .header(header::ACCEPT, &request.accept)
        .header(header::USER_AGENT, "LazyTerm")
        .header(header::CONNECTION, "close");
    if forward_http {
        if let Some(auth) = auth {
            let token = STANDARD.encode(format!("{}:{}", auth.username, auth.password));
            builder = builder.header(header::PROXY_AUTHORIZATION, format!("Basic {token}"));
        }
    }
    if let Some(token) = &request.authorization {
        builder = builder.header(header::AUTHORIZATION, token);
    }
    if request.body.is_some() {
        builder = builder
            .method("POST")
            .header(header::CONTENT_TYPE, "application/json");
    }
    let body = Full::new(Bytes::from(request.body.clone().unwrap_or_default()));
    let response = sender
        .send_request(builder.body(body).map_err(|_| REQUEST)?)
        .await
        .map_err(|_| PROXY_REQUEST)?;
    if forward_http && response.status() == 407 {
        return Err(AUTH.into());
    }
    Ok(Reply {
        response: Response::from(response.map(reqwest::Body::wrap)),
        request_error: PROXY_REQUEST,
        _driver: Some(driver),
    })
}

impl AppRequest {
    pub(super) fn download(url: String, route: AppRoute) -> Self {
        Self {
            url,
            route,
            accept: "*/*".into(),
            authorization: None,
            body: None,
            origin: None,
        }
    }

    pub(super) async fn send(mut self, app: &AppHandle, download: bool) -> Result<Reply, String> {
        let mut url = Url::parse(&self.url).map_err(|_| REQUEST)?;
        let mut redirects_left = if download || self.body.is_some() {
            10
        } else {
            5
        };
        loop {
            if !matches!(url.scheme(), "http" | "https")
                || url.host().is_none()
                || !url.username().is_empty()
                || url.password().is_some()
            {
                return Err(REQUEST.into());
            }
            url.set_fragment(None);
            #[cfg(target_os = "android")]
            if self.body.is_some()
                || self.authorization.is_some()
                || url.scheme() != "https"
                || (!download
                    && (!matches!(
                        url.host_str(),
                        Some(
                            "api.github.com"
                                | "github.com"
                                | "release-assets.githubusercontent.com"
                                | "objects.githubusercontent.com"
                                | "gitee.com"
                        )
                    ) || url.port().is_some()))
            {
                return Err(REQUEST.into());
            }

            #[cfg(target_os = "android")]
            let system_route;
            #[cfg(target_os = "android")]
            let route = if matches!(self.route, AppRoute::System) {
                system_route =
                    crate::android_updater::select_proxy(app, url.as_str(), download).await?;
                &system_route
            } else {
                &self.route
            };
            #[cfg(not(target_os = "android"))]
            let route = &self.route;
            // Preserve reqwest's existing POST/redirect behavior on routes
            // previously served by the plugin. Downloads and Android system
            // selection still evaluate each redirect in the loop below.
            let native_defaults = !download
                && (matches!(self.route, AppRoute::Direct)
                    || (cfg!(not(target_os = "android"))
                        && matches!(self.route, AppRoute::System)));
            let reply = if matches!(route, AppRoute::Proxy { .. }) {
                send_proxy(route, &url, &self).await?
            } else {
                // Direct and system downloads keep reqwest's native client. Android
                // asks ProxySelector again for each redirect, including exclusions.
                let mut client = reqwest::Client::builder();
                if native_defaults {
                    client = client.cookie_provider(app.state::<Arc<AppCookies>>().inner().clone());
                    if self.body.is_none() {
                        client = client
                            .connect_timeout(Duration::from_secs(5))
                            .redirect(reqwest::redirect::Policy::limited(5));
                    }
                } else {
                    client = client.redirect(reqwest::redirect::Policy::none());
                }
                if matches!(route, AppRoute::Direct) {
                    client = client.no_proxy();
                }
                let client = client.build().map_err(|_| REQUEST)?;
                let mut builder = match &self.body {
                    Some(body) => client
                        .post(url.clone())
                        .header(header::CONTENT_TYPE, "application/json")
                        .body(body.clone()),
                    None => client.get(url.clone()),
                };
                if native_defaults {
                    if let Some(token) = &self.authorization {
                        builder = builder.header(header::AUTHORIZATION, token);
                    }
                    if let Some(origin) = &self.origin {
                        builder = builder.header(header::ORIGIN, origin);
                    }
                }
                let response = builder
                    .header(header::ACCEPT, &self.accept)
                    .header(header::USER_AGENT, "LazyTerm")
                    .send()
                    .await
                    .map_err(|e| {
                        if e.is_timeout() {
                            TIMEOUT.to_string()
                        } else {
                            REQUEST.into()
                        }
                    })?;
                Reply {
                    response,
                    request_error: REQUEST,
                    _driver: None,
                }
            };
            if native_defaults {
                return Ok(reply);
            }
            let status = reply.response.status().as_u16();
            if !matches!(status, 301 | 302 | 303 | 307 | 308) {
                return Ok(reply);
            }
            let Some(location) = reply.response.headers().get(header::LOCATION) else {
                return Ok(reply);
            };
            if redirects_left == 0 {
                return Err(reply.request_error.into());
            }
            redirects_left -= 1;
            let next = url
                .join(location.to_str().map_err(|_| reply.request_error)?)
                .map_err(|_| reply.request_error)?;
            if next.origin() != url.origin() {
                self.authorization = None;
            }
            if matches!(status, 301 | 302 | 303) {
                self.body = None;
            }
            url = next;
        }
    }
}

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum HttpEvent {
    Headers { status: u16, content_type: String },
    Data { data: Vec<u8> },
    End,
    Error { code: String },
}

struct PendingRequest {
    _cancel: oneshot::Sender<()>,
    events: Arc<Mutex<mpsc::Receiver<HttpEvent>>>,
}
impl tauri::Resource for PendingRequest {}

// A reload can discard JS before its pagehide IPC arrives. Drop only this
// webview's HTTP resources, leaving independent downloads and sessions alone.
pub fn cancel_page_requests(webview: &Webview) {
    let mut table = webview.resources_table();
    let ids: Vec<_> = table
        .names()
        .filter_map(|(id, _)| table.get::<PendingRequest>(id).ok().map(|_| id))
        .collect();
    for id in ids {
        let _ = table.take::<PendingRequest>(id);
    }
}

async fn stream_response(
    app: &AppHandle,
    request: AppRequest,
    events: &mpsc::Sender<HttpEvent>,
) -> Result<(), String> {
    let mut reply = request.send(app, false).await?;
    let response = &mut reply.response;
    let content_type = response
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default()
        .to_owned();
    events
        .send(HttpEvent::Headers {
            status: response.status().as_u16(),
            content_type,
        })
        .await
        .map_err(|_| REQUEST)?;
    while let Some(chunk) = response.chunk().await.map_err(|_| reply.request_error)? {
        for part in chunk.chunks(64 * 1024) {
            events
                .send(HttpEvent::Data {
                    data: part.to_vec(),
                })
                .await
                .map_err(|_| REQUEST)?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn start_app_request(webview: Webview, mut request: AppRequest) -> u32 {
    request.origin = webview.url().ok().map(|url| {
        if url.scheme() == "tauri" {
            "tauri://localhost".into()
        } else {
            url.origin().ascii_serialization()
        }
    });
    let (cancel, cancelled) = oneshot::channel();
    let (events, receiver) = mpsc::channel(1);
    let id = webview.resources_table().add(PendingRequest {
        _cancel: cancel,
        events: Arc::new(Mutex::new(receiver)),
    });
    let app = webview.app_handle().clone();
    tauri::async_runtime::spawn(async move {
        let result = tokio::select! {
            biased;
            _ = cancelled => return,
            result = stream_response(&app, request, &events) => result,
        };
        let _ = events
            .send(match result {
                Ok(()) => HttpEvent::End,
                Err(code) => HttpEvent::Error { code },
            })
            .await;
    });
    id
}

#[tauri::command]
pub async fn read_app_response(webview: Webview, id: u32) -> Result<HttpEvent, String> {
    // Clone only the receiver so cancelling the resource wakes a blocked read.
    let events = webview
        .resources_table()
        .get::<PendingRequest>(id)
        .map_err(|_| REQUEST)?
        .events
        .clone();
    let event = events.lock().await.recv().await;
    if matches!(event, None | Some(HttpEvent::End | HttpEvent::Error { .. })) {
        cancel_app_request(webview, id);
    }
    event.ok_or_else(|| REQUEST.to_string())
}

#[tauri::command]
pub fn cancel_app_request(webview: Webview, id: u32) {
    let _ = webview.resources_table().take::<PendingRequest>(id);
}
