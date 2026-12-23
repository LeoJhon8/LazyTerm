//! Establish a byte stream to the SSH target without resolving its name locally.
use super::ssh_auth::{authenticate_jump, connect_client};
use crate::types::{ProxyAuth, SshConnectConfig, SshProxy};
use base64::{engine::general_purpose::STANDARD, Engine};
use std::net::IpAddr;
use std::path::PathBuf;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, BufReader};
use tokio::net::TcpStream;

pub(super) trait ProxyStream: AsyncRead + AsyncWrite + Unpin + Send {}
impl<T: AsyncRead + AsyncWrite + Unpin + Send> ProxyStream for T {}
pub(super) type Tunnel = Box<dyn ProxyStream>;

const INVALID: &str = "SSH_PROXY_INVALID";
pub(super) const AUTH: &str = "SSH_PROXY_AUTH";
pub(super) const PROTOCOL: &str = "SSH_PROXY_PROTOCOL";
pub(super) const FORWARD: &str = "SSH_PROXY_FORWARD";
pub(super) const TARGET: &str = "SSH_PROXY_TARGET";
pub(super) const UNREACHABLE: &str = "SSH_PROXY_UNREACHABLE";

fn host_name(host: &str) -> Result<&str, String> {
    let name = host
        .strip_prefix('[')
        .and_then(|s| s.strip_suffix(']'))
        .unwrap_or(host);
    if (name != host && !matches!(name.parse::<IpAddr>(), Ok(IpAddr::V6(_))))
        || name.is_empty()
        || name.len() > 255
        || name
            .chars()
            .any(|c| c.is_control() || c.is_whitespace() || "/\\?#@[]".contains(c))
        || (name.contains(':') && name.parse::<IpAddr>().is_err())
    {
        return Err(INVALID.into());
    }
    Ok(name)
}

async fn socket(host: &str, port: u16) -> Result<TcpStream, String> {
    if port == 0 {
        return Err(INVALID.into());
    }
    TcpStream::connect((host_name(host)?, port))
        .await
        .map_err(|e| format!("{UNREACHABLE}: {e}"))
}

pub(super) async fn open(
    proxy: &SshProxy,
    target: &SshConnectConfig,
    known_hosts: Option<PathBuf>,
) -> Result<Tunnel, String> {
    let host = host_name(&target.host)?;
    let port = target.port;
    if port == 0 {
        return Err(INVALID.into());
    }
    match proxy {
        SshProxy::Jump { config } => {
            if config.proxy.is_some()
                || config.proxy_route.is_some()
                || (host.eq_ignore_ascii_case(host_name(&config.host)?) && port == config.port)
            {
                return Err(INVALID.into());
            }
            let stream = socket(&config.host, config.port).await?;
            let mut jump =
                connect_client(config, known_hosts, Some(Box::new(stream)), true).await?;
            authenticate_jump(&mut jump, config).await?;
            // ChannelStream owns the channel sender for the lifetime of the target transport.
            let channel = jump
                .channel_open_direct_tcpip(host, port.into(), "127.0.0.1", 0)
                .await
                .map_err(|err| match err {
                    russh::Error::ChannelOpenFailure(russh::ChannelOpenFailure::ConnectFailed) => {
                        TARGET
                    }
                    other => transport_error(&other).unwrap_or(FORWARD),
                })?;
            Ok(Box::new(channel.into_stream()))
        }
        SshProxy::Socks5 {
            host: server,
            port: proxy_port,
            auth,
        } => {
            let mut stream = socket(server, *proxy_port).await?;
            socks5(&mut stream, host, port, auth.as_ref()).await?;
            Ok(Box::new(stream))
        }
        SshProxy::Http {
            host: server,
            port: proxy_port,
            auth,
        } => {
            let stream = socket(server, *proxy_port).await?;
            http_connect(stream, host, port, auth.as_ref()).await
        }
    }
}

pub(super) const TIMEOUT: &str = "SSH_PROXY_TIMEOUT";

pub(super) fn transport_error(error: &russh::Error) -> Option<&'static str> {
    use russh::Error::*;
    match error {
        ConnectionTimeout | KeepaliveTimeout | InactivityTimeout => Some(TIMEOUT),
        IO(e) if e.kind() == std::io::ErrorKind::TimedOut => Some(TIMEOUT),
        Disconnect | SendError | RecvError | IO(_) => Some(UNREACHABLE),
        _ => None,
    }
}

fn io_error(error: std::io::Error) -> String {
    format!("{UNREACHABLE}: {error}")
}

pub(super) async fn socks5(
    stream: &mut TcpStream,
    host: &str,
    port: u16,
    auth: Option<&ProxyAuth>,
) -> Result<(), String> {
    let method = if auth.is_some() { 2 } else { 0 };
    stream.write_all(&[5, 1, method]).await.map_err(io_error)?;
    let mut reply = [0; 2];
    stream.read_exact(&mut reply).await.map_err(io_error)?;
    if reply[0] != 5 {
        return Err(PROTOCOL.into());
    }
    if reply[1] != method {
        return Err(AUTH.into());
    }
    if let Some(auth) = auth {
        let mut login = vec![1];
        for value in [&auth.username, &auth.password] {
            if !(1..=255).contains(&value.len()) {
                return Err("SSH_PROXY_SOCKS_LENGTH".into());
            }
            login.push(value.len() as u8);
            login.extend_from_slice(value.as_bytes());
        }
        stream.write_all(&login).await.map_err(io_error)?;
        stream.read_exact(&mut reply).await.map_err(io_error)?;
        if reply != [1, 0] {
            return Err(AUTH.into());
        }
    }

    let mut request = vec![5, 1, 0];
    match host.parse::<IpAddr>() {
        Ok(IpAddr::V4(ip)) => {
            request.push(1);
            request.extend_from_slice(&ip.octets());
        }
        Ok(IpAddr::V6(ip)) => {
            request.push(4);
            request.extend_from_slice(&ip.octets());
        }
        Err(_) => {
            request.extend_from_slice(&[3, host.len() as u8]);
            request.extend_from_slice(host.as_bytes());
        }
    }
    request.extend_from_slice(&port.to_be_bytes());
    stream.write_all(&request).await.map_err(io_error)?;
    let mut response = [0; 4];
    stream.read_exact(&mut response).await.map_err(io_error)?;
    if response[0] != 5 || response[2] != 0 {
        return Err(PROTOCOL.into());
    }
    if response[1] != 0 {
        let code = if matches!(response[1], 3..=6) {
            TARGET
        } else {
            FORWARD
        };
        return Err(format!("{code}: SOCKS5 {}", response[1]));
    }
    let length = match response[3] {
        1 => 4,
        4 => 16,
        3 => stream.read_u8().await.map_err(io_error)? as usize,
        _ => return Err(PROTOCOL.into()),
    };
    stream
        .read_exact(&mut [0; 257][..length + 2])
        .await
        .map_err(io_error)?;
    Ok(())
}

pub(super) async fn http_connect(
    mut stream: TcpStream,
    host: &str,
    port: u16,
    auth: Option<&ProxyAuth>,
) -> Result<Tunnel, String> {
    let authority = if host.contains(':') {
        format!("[{host}]:{port}")
    } else {
        format!("{host}:{port}")
    };
    let mut request = format!("CONNECT {authority} HTTP/1.1\r\nHost: {authority}\r\n");
    if let Some(auth) = auth {
        if auth.username.contains(':') {
            return Err("SSH_PROXY_HTTP_USERNAME".into());
        }
        if auth.username.is_empty() || auth.password.is_empty() {
            return Err(INVALID.into());
        }
        let token = STANDARD.encode(format!("{}:{}", auth.username, auth.password));
        request.push_str(&format!("Proxy-Authorization: Basic {token}\r\n"));
    }
    request.push_str("\r\n");
    stream
        .write_all(request.as_bytes())
        .await
        .map_err(io_error)?;

    // Preserve any SSH banner received in the same read as the HTTP response.
    let mut stream = BufReader::new(stream);
    let mut header = Vec::new();
    while !header.ends_with(b"\r\n\r\n") {
        if header.len() >= 16384 {
            return Err(PROTOCOL.into());
        }
        header.push(stream.read_u8().await.map_err(io_error)?);
    }
    let line = header.split(|&b| b == b'\r').next().ok_or(PROTOCOL)?;
    let mut words = std::str::from_utf8(line)
        .map_err(|_| PROTOCOL)?
        .split_ascii_whitespace();
    if !matches!(words.next(), Some("HTTP/1.0" | "HTTP/1.1")) {
        return Err(PROTOCOL.into());
    }
    let status = words
        .next()
        .filter(|s| s.len() == 3 && s.bytes().all(|b| b.is_ascii_digit()))
        .and_then(|s| s.parse::<u16>().ok())
        .ok_or(PROTOCOL)?;
    match status {
        200..=299 => Ok(Box::new(stream)),
        407 => Err(AUTH.into()),
        502..=504 => Err(format!("{TARGET}: HTTP {status}")),
        _ => Err(format!("{FORWARD}: HTTP {status}")),
    }
}
