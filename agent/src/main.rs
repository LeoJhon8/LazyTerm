#[cfg(target_os = "linux")]
mod linux;

#[cfg(target_os = "linux")]
fn main() -> std::process::ExitCode {
    match linux::run() {
        Ok(code) => std::process::ExitCode::from(code),
        Err(err) => {
            eprintln!("lazyterm-agent: {err}");
            std::process::ExitCode::FAILURE
        }
    }
}

#[cfg(not(target_os = "linux"))]
fn main() -> std::process::ExitCode {
    eprintln!("lazyterm-agent requires a Linux host.");
    std::process::ExitCode::FAILURE
}
