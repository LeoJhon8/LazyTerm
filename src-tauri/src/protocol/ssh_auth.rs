//! SSH 认证模块
//! 提供共享的 SSH 认证函数，消除 commands.rs 中的重复代码

use russh::client;
use russh::keys::known_hosts::{
    check_known_hosts, check_known_hosts_path, known_host_keys, known_host_keys_path,
    learn_known_hosts, learn_known_hosts_path,
};
use russh::keys::{self, PrivateKey, PrivateKeyWithHashAlg, PublicKey};
use std::collections::HashSet;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use super::ssh_proxy;
use crate::types::SshConnectConfig;

pub fn build_ssh_client_config(config: &SshConnectConfig) -> client::Config {
    let keepalive_interval = effective_keepalive_interval(config);

    crate::logging::info(
        "SSH/config",
        format!(
            "{}:{} effective keepalive interval: {}",
            config.host,
            config.port,
            keepalive_interval
                .map(|duration| format!("{}s", duration.as_secs()))
                .unwrap_or_else(|| "disabled".to_string())
        ),
    );

    client::Config {
        inactivity_timeout: None,
        keepalive_interval,
        ..Default::default()
    }
}

fn effective_keepalive_interval(config: &SshConnectConfig) -> Option<Duration> {
    if config.keep_alive != Some(true) {
        return None;
    }

    Some(Duration::from_secs(
        config.keep_alive_interval.unwrap_or(60).max(1),
    ))
}

/// SSH 客户端处理器
#[derive(Clone)]
pub struct SshClientHandler {
    host: String,
    port: u16,
    auto_update_changed_host_keys: bool,
    known_hosts_path: Option<std::path::PathBuf>,
    host_key_error: Arc<Mutex<Option<String>>>,
}

impl SshClientHandler {
    pub fn new(
        host: String,
        port: u16,
        auto_update_changed_host_keys: bool,
        known_hosts_path: Option<std::path::PathBuf>,
    ) -> Self {
        Self {
            host,
            port,
            auto_update_changed_host_keys,
            known_hosts_path,
            host_key_error: Arc::new(Mutex::new(None)),
        }
    }

    /// 验证 known_hosts 文件；首次连接采用 TOFU，密钥变化时按用户设置处理。
    ///
    /// 策略：
    /// 1. 密钥匹配 → 接受
    /// 2. 首次连接（未记录）→ 记录密钥并接受（Trust On First Use）
    /// 3. 密钥变更 → 默认拒绝；用户开启自动更新后替换旧记录并接受
    fn verify_known_hosts(&self, server_key: &PublicKey) -> bool {
        use crate::logging;

        let check_result = match self.known_hosts_path.as_ref() {
            Some(path) => check_known_hosts_path(&self.host, self.port, server_key, path),
            None => check_known_hosts(&self.host, self.port, server_key),
        };

        match check_result {
            Ok(true) => {
                logging::info(
                    "SSH/hostkey",
                    format!("主机密钥验证通过: {}:{}", self.host, self.port),
                );
                true
            }
            Ok(false) => {
                // 未找到该主机的记录，首次连接 → 记录密钥
                logging::info(
                    "SSH/hostkey",
                    format!(
                        "首次连接主机 {}:{}，记录公钥到 known_hosts",
                        self.host, self.port
                    ),
                );
                let learn_result = match self.known_hosts_path.as_ref() {
                    Some(path) => learn_known_hosts_path(&self.host, self.port, server_key, path),
                    None => learn_known_hosts(&self.host, self.port, server_key),
                };
                if let Err(e) = learn_result {
                    logging::warn("SSH/hostkey", format!("写入 known_hosts 失败: {}", e));
                }
                true
            }
            Err(keys::Error::KeyChanged { line }) => {
                if self.auto_update_changed_host_keys {
                    logging::warn(
                        "SSH/hostkey",
                        format!(
                            "主机 {}:{} 的公钥已变更（旧记录在第 {} 行），按设置自动更新 known_hosts",
                            self.host, self.port, line
                        ),
                    );

                    match self.remove_and_relearn(server_key) {
                        Ok(removed_count) => {
                            logging::info(
                                "SSH/hostkey",
                                format!(
                                    "已自动更新主机 {}:{} 的密钥，移除 {} 条旧记录",
                                    self.host, self.port, removed_count
                                ),
                            );
                            true
                        }
                        Err(error) => self.reject_host_key(format!(
                            "SSH host key has changed for {}:{} (known_hosts line {}), automatic known_hosts update failed: {}",
                            self.host, self.port, line, error
                        )),
                    }
                } else {
                    self.reject_host_key(format!(
                        "SSH host key has changed for {}:{} (known_hosts line {})",
                        self.host, self.port, line
                    ))
                }
            }
            Err(e) => self.reject_host_key(format!(
                "SSH known_hosts verification failed for {}:{}: {}",
                self.host, self.port, e
            )),
        }
    }

    fn reject_host_key(&self, message: String) -> bool {
        crate::logging::warn("SSH/hostkey", &message);
        if let Ok(mut error) = self.host_key_error.lock() {
            *error = Some(message);
        }
        false
    }

    /// 从 known_hosts 中移除当前主机的旧记录，再写入服务器提供的新密钥。
    /// 写入新密钥失败时恢复原文件，避免留下半完成状态。
    fn remove_and_relearn(&self, server_key: &PublicKey) -> Result<usize, String> {
        let known_keys_result = match self.known_hosts_path.as_ref() {
            Some(path) => known_host_keys_path(&self.host, self.port, path),
            None => known_host_keys(&self.host, self.port),
        };
        let lines_to_remove: HashSet<usize> = known_keys_result
            .map_err(|error| format!("读取 known_hosts 条目失败: {error}"))?
            .into_iter()
            .map(|(line, _)| line)
            .collect();

        if lines_to_remove.is_empty() {
            return Err("未找到需要替换的 known_hosts 记录".to_string());
        }

        let known_hosts_path = self
            .known_hosts_path
            .clone()
            .or_else(get_known_hosts_path)
            .ok_or_else(|| "无法确定 known_hosts 文件路径".to_string())?;
        let original_content = std::fs::read_to_string(&known_hosts_path)
            .map_err(|error| format!("读取 known_hosts 失败: {error}"))?;
        let filtered_content: String = original_content
            .split_inclusive('\n')
            .enumerate()
            .filter(|(index, _)| !lines_to_remove.contains(&(index + 1)))
            .map(|(_, line)| line)
            .collect();

        std::fs::write(&known_hosts_path, &filtered_content)
            .map_err(|error| format!("移除旧的 known_hosts 记录失败: {error}"))?;

        let learn_result = match self.known_hosts_path.as_ref() {
            Some(path) => learn_known_hosts_path(&self.host, self.port, server_key, path),
            None => learn_known_hosts(&self.host, self.port, server_key),
        };
        if let Err(error) = learn_result {
            return match std::fs::write(&known_hosts_path, &original_content) {
                Ok(()) => Err(format!("写入新密钥失败，已恢复原记录: {error}")),
                Err(rollback_error) => Err(format!(
                    "写入新密钥失败且无法恢复原记录: {error}; rollback failed: {rollback_error}"
                )),
            };
        }

        Ok(lines_to_remove.len())
    }
}

/// 获取 known_hosts 文件路径（与 russh keys 内部逻辑一致）。
fn get_known_hosts_path() -> Option<std::path::PathBuf> {
    Some(home::home_dir()?.join(".ssh").join("known_hosts"))
}

impl client::Handler for SshClientHandler {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        server_public_key: &PublicKey,
    ) -> Result<bool, Self::Error> {
        Ok(self.verify_known_hosts(server_public_key))
    }

    async fn disconnected(
        &mut self,
        reason: client::DisconnectReason<Self::Error>,
    ) -> Result<(), Self::Error> {
        crate::logging::warn(
            "SSH/client",
            format!("{}:{} disconnected: {reason:?}", self.host, self.port),
        );
        Ok(())
    }

    async fn channel_close(
        &mut self,
        channel: russh::ChannelId,
        _session: &mut client::Session,
    ) -> Result<(), Self::Error> {
        crate::logging::warn(
            "SSH/client",
            format!(
                "{}:{} received channel_close for {channel:?}",
                self.host, self.port
            ),
        );
        Ok(())
    }

    async fn channel_eof(
        &mut self,
        channel: russh::ChannelId,
        _session: &mut client::Session,
    ) -> Result<(), Self::Error> {
        crate::logging::warn(
            "SSH/client",
            format!(
                "{}:{} received channel_eof for {channel:?}",
                self.host, self.port
            ),
        );
        Ok(())
    }
}

/// 加载 SSH 私钥
///
/// 注意：russh keys 使用 decode_secret_key 而不是 from_openssh
pub async fn load_ssh_key(path: &str, passphrase: Option<String>) -> Result<PrivateKey, String> {
    let path = std::path::Path::new(path);

    if !path.exists() {
        return Err(format!("私钥文件不存在: {}", path.display()));
    }

    let key_content = tokio::fs::read_to_string(path)
        .await
        .map_err(|e| format!("读取私钥文件失败: {}", e))?;

    // decode_secret_key 支持: OpenSSH, PKCS#1, PKCS#8 以及多种加密算法
    keys::decode_secret_key(&key_content, passphrase.as_deref())
        .map_err(|e| format!("私钥解析失败: {:?}. 请检查格式或密码。", e))
}

pub fn load_ssh_key_content(
    key_content: &str,
    passphrase: Option<String>,
) -> Result<PrivateKey, String> {
    keys::decode_secret_key(key_content, passphrase.as_deref())
        .map_err(|e| format!("私钥解析失败: {:?}. 请检查格式或密码。", e))
}

/// Preserve transport failures separately from an invalid key or explicit rejection.
#[derive(Debug, thiserror::Error)]
enum AuthError {
    #[error("{0}")]
    Login(String),
    #[error("{0}")]
    Transport(&'static str),
}

impl From<String> for AuthError {
    fn from(reason: String) -> Self {
        Self::Login(reason)
    }
}

fn auth_request_error(error: russh::Error, action: &str) -> AuthError {
    match ssh_proxy::transport_error(&error) {
        Some(code) => AuthError::Transport(code),
        None => AuthError::Login(format!("{action}: {error}")),
    }
}

async fn authenticate_with_key(
    handle: &mut client::Handle<SshClientHandler>,
    username: &str,
    key: Result<PrivateKey, String>,
) -> Result<(), AuthError> {
    let key_pair = Arc::new(key?);
    let hash_alg = handle
        .best_supported_rsa_hash()
        .await
        .map_err(|e| auth_request_error(e, "查询 RSA 签名算法失败"))?
        .flatten();
    let result = handle
        .authenticate_publickey(
            username.to_string(),
            PrivateKeyWithHashAlg::new(key_pair, hash_alg),
        )
        .await
        .map_err(|e| auth_request_error(e, "私钥认证请求失败"))?;
    if result.success() {
        Ok(())
    } else {
        Err(AuthError::Login("私钥认证被拒绝".to_string()))
    }
}

// 以下函数暂时未被使用，但保留供将来扩展
#[allow(dead_code)]
/// 使用密码认证
async fn authenticate_with_password(
    handle: &mut client::Handle<SshClientHandler>,
    username: &str,
    password: &str,
) -> Result<(), String> {
    let auth_result = handle
        .authenticate_password(username.to_string(), password)
        .await
        .map_err(|e| format!("密码认证请求失败: {}", e))?;

    if auth_result.success() {
        Ok(())
    } else {
        Err("密码认证被拒绝".to_string())
    }
}

fn ssh_ready_timeout(config: &SshConnectConfig) -> Duration {
    Duration::from_millis(config.ready_timeout.unwrap_or(30_000).clamp(1_000, 120_000))
}

/// 执行完整的 SSH 认证（多策略）
///
/// 用户明确选择无密码连接时，使用 SSH 的 none 认证方式。
/// 认证策略优先级：
/// 1. 如果提供了私钥路径，先尝试私钥认证
/// 2. 如果私钥认证失败或没有私钥，尝试 keyboard-interactive（支持多轮交互）
/// 3. 如果 keyboard-interactive 失败且有密码，尝试密码认证
///
/// 注意：此函数会记录日志到应用日志系统
pub async fn authenticate_ssh(
    handle: &mut client::Handle<SshClientHandler>,
    config: &SshConnectConfig,
) -> Result<(), String> {
    authenticate(handle, config, false)
        .await
        .map_err(|e| e.to_string())
}

pub(super) async fn authenticate_jump(
    handle: &mut client::Handle<SshClientHandler>,
    config: &SshConnectConfig,
) -> Result<(), String> {
    authenticate(handle, config, true).await.map_err(|error| {
        match error {
            AuthError::Transport(code) => code,
            // russh can return a failed auth reply when its reply channel closes.
            AuthError::Login(_) if handle.is_closed() => ssh_proxy::UNREACHABLE,
            AuthError::Login(_) => ssh_proxy::AUTH,
        }
        .to_string()
    })
}

async fn authenticate(
    handle: &mut client::Handle<SshClientHandler>,
    config: &SshConnectConfig,
    jump: bool,
) -> Result<(), AuthError> {
    use crate::logging;

    let username = &config.username;
    if config.authenticate_without_password {
        let timeout = ssh_ready_timeout(config);
        let result = tokio::time::timeout(timeout, handle.authenticate_none(username.as_str()))
            .await
            .map_err(|_| {
                if jump {
                    AuthError::Transport(ssh_proxy::TIMEOUT)
                } else {
                    AuthError::Login(format!(
                        "SSH 连接超时（等待无密码认证，{} ms）",
                        timeout.as_millis()
                    ))
                }
            })?
            .map_err(|error| {
                if jump {
                    auth_request_error(error, "SSH 无密码认证出错")
                } else {
                    AuthError::Login(format!("SSH 无密码认证出错：{error}"))
                }
            })?;
        return if result.success() {
            Ok(())
        } else {
            Err(AuthError::Login(
                "SSH 认证失败：服务器不允许无密码登录".to_string(),
            ))
        };
    }

    let mut authenticated = false;
    let mut attempted_key = false;
    let mut attempted_pwd = false;

    // 策略 1: 私钥认证
    if let Some(ref key_path) = config.private_key_path {
        if !key_path.trim().is_empty() {
            attempted_key = true;
            logging::info("SSH/auth", format!("尝试私钥文件认证: {key_path}"));
            match authenticate_with_key(
                handle,
                username,
                load_ssh_key(key_path, config.private_key_passphrase.clone()).await,
            )
            .await
            {
                Ok(()) => {
                    logging::info("SSH/auth", "私钥认证成功");
                    authenticated = true;
                }
                Err(e @ AuthError::Transport(_)) if jump => return Err(e),
                Err(e) => {
                    logging::warn("SSH/auth", format!("私钥认证失败: {e}"));
                }
            }
        }
    }

    if !authenticated {
        if let Some(ref key_content) = config.private_key {
            if !key_content.trim().is_empty() {
                attempted_key = true;
                logging::info("SSH/auth", "尝试私钥内容认证");
                match authenticate_with_key(
                    handle,
                    username,
                    load_ssh_key_content(key_content, config.private_key_passphrase.clone()),
                )
                .await
                {
                    Ok(()) => {
                        logging::info("SSH/auth", "私钥认证成功");
                        authenticated = true;
                    }
                    Err(e @ AuthError::Transport(_)) if jump => return Err(e),
                    Err(e) => {
                        logging::warn("SSH/auth", format!("私钥认证失败: {e}"));
                    }
                }
            }
        }
    }

    // 策略 2 & 3: keyboard-interactive -> 密码认证
    if !authenticated {
        if let Some(ref password) = config.password {
            if !password.is_empty() {
                attempted_pwd = true;
                authenticated = authenticate_keyboard_interactive_then_password(
                    handle, username, password, jump,
                )
                .await?;
            }
        }
    }

    if authenticated {
        Ok(())
    } else {
        logging::warn("SSH/auth", "所有认证方式均已尝试，认证失败");
        if attempted_key && attempted_pwd {
            Err(AuthError::Login(
                "SSH 认证失败：私钥验证失败，且密码错误".to_string(),
            ))
        } else if attempted_pwd {
            Err(AuthError::Login(
                "SSH 认证失败：密码错误或被服务器拒绝".to_string(),
            ))
        } else if attempted_key {
            Err(AuthError::Login(
                "SSH 认证失败：私钥无效或不匹配".to_string(),
            ))
        } else {
            Err(AuthError::Login(
                "SSH 认证失败：未提供有效的密码或私钥".to_string(),
            ))
        }
    }
}

/// Keyboard-interactive 认证，失败时回退到密码认证
///
/// 这是 commands.rs 中的实际逻辑，支持多轮交互
async fn authenticate_keyboard_interactive_then_password(
    handle: &mut client::Handle<SshClientHandler>,
    username: &str,
    password: &str,
    jump: bool,
) -> Result<bool, AuthError> {
    use crate::logging;

    logging::info("SSH/auth", "开始 Keyboard-Interactive 认证");

    tokio::time::sleep(std::time::Duration::from_millis(100)).await;

    let kbd_start_res = tokio::time::timeout(
        std::time::Duration::from_secs(10),
        handle.authenticate_keyboard_interactive_start(username.to_string(), None),
    )
    .await;

    let kbd_start_enum = match kbd_start_res {
        Ok(Ok(res)) => Some(res),
        Ok(Err(error)) if jump => {
            if let Some(code) = ssh_proxy::transport_error(&error) {
                return Err(AuthError::Transport(code));
            }
            None
        }
        Err(_) if jump => return Err(AuthError::Transport(ssh_proxy::TIMEOUT)),
        _ => None,
    };

    let mut kbd_authenticated = false;
    let mut should_fallback_to_password = false;

    if let Some(res) = kbd_start_enum {
        let mut current_kbd_res = Ok(res);
        for i in 0..5 {
            match current_kbd_res {
                Ok(client::KeyboardInteractiveAuthResponse::Success) => {
                    logging::info("SSH/auth", "Keyboard-Interactive 认证成功");
                    kbd_authenticated = true;
                    break;
                }
                Ok(client::KeyboardInteractiveAuthResponse::InfoRequest {
                    prompts, name, ..
                }) => {
                    logging::info(
                        "SSH/auth",
                        format!(
                            "收到交互请求: round={} name='{}' prompts={}",
                            i + 1,
                            name,
                            prompts.len()
                        ),
                    );
                    let mut responses = Vec::new();
                    for _p in prompts.iter() {
                        responses.push(password.to_string());
                    }
                    current_kbd_res = handle
                        .authenticate_keyboard_interactive_respond(responses)
                        .await;
                }
                Ok(client::KeyboardInteractiveAuthResponse::Failure { .. }) => {
                    logging::warn("SSH/auth", "Keyboard-Interactive 被拒绝，切换密码认证");
                    should_fallback_to_password = true;
                    break;
                }
                Err(e) => {
                    if jump {
                        if let Some(code) = ssh_proxy::transport_error(&e) {
                            return Err(AuthError::Transport(code));
                        }
                    }
                    logging::warn("SSH/auth", format!("Keyboard-Interactive 流程错误: {e:?}"));
                    should_fallback_to_password = true;
                    break;
                }
            }
        }
    } else {
        logging::warn(
            "SSH/auth",
            "Keyboard-Interactive 启动失败或超时，尝试标准密码认证",
        );
        should_fallback_to_password = true;
    }

    if kbd_authenticated {
        Ok(true)
    } else if should_fallback_to_password {
        logging::info("SSH/auth", "开始标准密码认证");
        match handle
            .authenticate_password(username.to_string(), password.to_string())
            .await
        {
            Ok(auth_result) if auth_result.success() => {
                logging::info("SSH/auth", "标准密码认证成功");
                Ok(true)
            }
            Ok(_) => {
                logging::warn("SSH/auth", "标准密码认证被服务器拒绝");
                Ok(false)
            }
            Err(e) => {
                if jump {
                    if let Some(code) = ssh_proxy::transport_error(&e) {
                        return Err(AuthError::Transport(code));
                    }
                }
                logging::warn("SSH/auth", format!("标准密码认证出错: {e:?}"));
                Ok(false)
            }
        }
    } else {
        Ok(false)
    }
}

/// 创建 SSH 客户端配置

/// 建立 SSH 连接并认证
pub async fn connect_and_authenticate(
    config: &SshConnectConfig,
) -> Result<client::Handle<SshClientHandler>, String> {
    connect_and_authenticate_with_known_hosts(config, None).await
}

/// 建立 SSH 连接并认证，可为移动端指定应用私有的 known_hosts 文件。
pub async fn connect_and_authenticate_with_known_hosts(
    config: &SshConnectConfig,
    known_hosts_path: Option<std::path::PathBuf>,
) -> Result<client::Handle<SshClientHandler>, String> {
    let mut handle = connect_transport(config, known_hosts_path, ssh_ready_timeout(config)).await?;
    authenticate_ssh(&mut handle, config).await?;
    crate::logging::info("SSH/auth", "auth success");
    Ok(handle)
}

pub(super) async fn connect_transport(
    config: &SshConnectConfig,
    known_hosts_path: Option<std::path::PathBuf>,
    timeout: Duration,
) -> Result<client::Handle<SshClientHandler>, String> {
    let deadline = tokio::time::Instant::now() + timeout;
    let stream = match (&config.proxy_route, &config.proxy) {
        (None, None) => None,
        (Some(route), Some(proxy)) if !route.is_empty() => {
            let tunnel = ssh_proxy::open(proxy, config, known_hosts_path.clone());
            Some(
                tokio::time::timeout_at(deadline, tunnel)
                    .await
                    .map_err(|_| ssh_proxy::TIMEOUT)??,
            )
        }
        _ => return Err("SSH_PROXY_INVALID".into()),
    };
    tokio::time::timeout_at(
        deadline,
        connect_client(config, known_hosts_path, stream, false),
    )
    .await
    .map_err(|_| format!("SSH 连接超时（{} ms）", timeout.as_millis()))?
}

pub(super) async fn connect_client(
    config: &SshConnectConfig,
    known_hosts_path: Option<std::path::PathBuf>,
    stream: Option<ssh_proxy::Tunnel>,
    jump: bool,
) -> Result<client::Handle<SshClientHandler>, String> {
    let client_config = Arc::new(build_ssh_client_config(config));
    let client_handler = SshClientHandler::new(
        config.host.clone(),
        config.port,
        config.auto_update_changed_host_keys,
        known_hosts_path,
    );
    let host_key_error = client_handler.host_key_error.clone();

    let connect_result = match stream {
        Some(stream) => client::connect_stream(client_config, stream, client_handler).await,
        None => {
            client::connect(
                client_config,
                (config.host.as_str(), config.port),
                client_handler,
            )
            .await
        }
    };
    let handle = match connect_result {
        Ok(handle) => handle,
        Err(error) => {
            if let Ok(mut host_key_error) = host_key_error.lock() {
                if let Some(message) = host_key_error.take() {
                    if jump {
                        return Err(format!("SSH_PROXY_TRUST: {message}"));
                    }
                    return Err(message);
                }
            }
            if jump {
                let code = ssh_proxy::transport_error(&error).unwrap_or(ssh_proxy::PROTOCOL);
                return Err(format!("{code}: {error}"));
            }
            return Err(format!("连接失败: {}", error));
        }
    };

    crate::logging::info(
        "SSH/connect",
        format!("ssh connected: {}:{}", config.host, config.port),
    );

    Ok(handle)
}
