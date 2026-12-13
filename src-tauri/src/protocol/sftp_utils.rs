//! SFTP 工具模块
//! 提供 SFTP 相关的共享工具函数

use russh_sftp::client::SftpSession;
use std::path::Path;

pub async fn ensure_remote_dirs(sftp: &SftpSession, remote_path: &str) -> Result<(), String> {
    if let Some((parent, _)) = remote_path.rsplit_once('/') {
        ensure_remote_dir_path(sftp, parent).await?;
    }
    Ok(())
}

/// 确保远程目录路径存在，不把最后一段当作文件名处理
pub async fn ensure_remote_dir_path(sftp: &SftpSession, remote_dir: &str) -> Result<(), String> {
    let dir = remote_dir.trim_end_matches('/');
    if dir.is_empty() || dir == "/" {
        return Ok(());
    }

    let mut cur = String::new();
    let mut first = true;
    for part in dir.split('/') {
        if part.is_empty() {
            if first {
                cur.push('/');
            }
            first = false;
            continue;
        }
        if !cur.ends_with('/') && !cur.is_empty() {
            cur.push('/');
        }
        cur.push_str(part);
        let exists = sftp.try_exists(cur.clone()).await.unwrap_or(false);
        if !exists {
            if let Err(_e) = sftp.create_dir(cur.clone()).await {
                let exists_after = sftp.try_exists(cur.clone()).await.unwrap_or(false);
                if !exists_after {
                    return Err(format!("创建远程目录失败: {}", cur));
                }
            }
        }
        first = false;
    }

    Ok(())
}

/// 让服务器解析符号链接和 ..，避免本地折叠路径后指向不同的目录。
pub fn resolve_remote_path(path: &str, home_dir: &str) -> String {
    match path {
        "" | "~" | "~/" => home_dir.to_string(),
        _ if path.starts_with('/') => path.to_string(),
        // Without REALPATH the listing itself becomes the next request's relative path.
        _ if home_dir == "." => {
            let mut relative = path.strip_prefix("~/").unwrap_or(path);
            while let Some(rest) = relative.strip_prefix("./") {
                relative = rest;
            }
            match relative {
                "" | "." => ".".to_owned(),
                _ => format!("./{relative}"),
            }
        }
        _ => format!(
            "{}/{}",
            home_dir.trim_end_matches('/'),
            path.strip_prefix("~/").unwrap_or(path)
        ),
    }
}

/// 从完整路径中提取文件名
pub fn extract_filename(path: &str) -> Option<&str> {
    Path::new(path).file_name().and_then(|n| n.to_str())
}
