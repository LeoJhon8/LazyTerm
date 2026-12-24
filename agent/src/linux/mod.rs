mod client;
mod host;

use nix::errno::Errno;
use nix::poll::{poll, PollFd, PollFlags};
use nix::sys::socket::{self, sockopt::PeerCredentials, MsgFlags, UnixAddr};
use nix::unistd::geteuid;
use std::io::{self, Read};
use std::os::fd::{AsRawFd, OwnedFd};

// SOCK_SEQPACKET preserves message boundaries. A frame is a tag and up to 8 KiB.
const FRAME: usize = 8193;
const READY: u8 = 1;
const DATA: u8 = 2;
const SIZE: u8 = 3;
const EXIT: u8 = 4;
const ERROR: u8 = 5;
const INFO: u8 = 6;
const KILL: u8 = 7;
const TAKEOVER: u8 = 8;
const DETACHED: u8 = 9;
const RENAME: u8 = 10;

fn control_address(id: &str) -> io::Result<UnixAddr> {
    if !valid_id(id) {
        return Err(io::Error::other("invalid session ID"));
    }
    Ok(UnixAddr::new_abstract(
        format!("{}ctl.{id}", prefix()).as_bytes(),
    )?)
}

fn send(fd: &OwnedFd, packet: &[u8]) -> nix::Result<()> {
    socket::send(
        fd.as_raw_fd(),
        packet,
        MsgFlags::MSG_NOSIGNAL | MsgFlags::MSG_DONTWAIT,
    )?;
    Ok(())
}

fn recv(fd: &OwnedFd, buf: &mut [u8]) -> nix::Result<usize> {
    let n = socket::recv(
        fd.as_raw_fd(),
        buf,
        MsgFlags::MSG_DONTWAIT | MsgFlags::MSG_TRUNC,
    )?;
    if n > buf.len() {
        return Err(Errno::EMSGSIZE);
    }
    Ok(n)
}

fn same_user(fd: &OwnedFd) -> bool {
    socket::getsockopt(fd, PeerCredentials).is_ok_and(|p| p.uid() == geteuid().as_raw())
}

fn wait<const N: usize>(
    mut fds: [PollFd<'_>; N],
    timeout: Option<u16>,
) -> io::Result<[PollFlags; N]> {
    loop {
        match poll(&mut fds, timeout) {
            Ok(_) => return Ok(fds.map(|p| p.revents().unwrap_or(PollFlags::POLLERR))),
            Err(Errno::EINTR) => continue,
            Err(err) => return Err(err.into()),
        }
    }
}

fn prefix() -> String {
    format!("lazyterm.v1.{}.", geteuid())
}

fn valid_id(id: &str) -> bool {
    id.len() == 16
        && id
            .bytes()
            .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
}

fn valid_name(name: &str) -> bool {
    (1..=128).contains(&name.len())
        && name
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
}

fn address(id: &str) -> io::Result<UnixAddr> {
    if !valid_id(id) {
        return Err(io::Error::other("invalid session ID"));
    }
    Ok(UnixAddr::new_abstract(
        format!("{}{id}", prefix()).as_bytes(),
    )?)
}

fn list(managed: bool) -> io::Result<u8> {
    // Linux marks listening sockets with SO_ACCEPTCON. Names aid discovery only.
    let marker = format!("@{}", prefix());
    let sockets = std::fs::read("/proc/net/unix")?;
    let mut ids = Vec::new();
    let mut names = std::collections::HashMap::new();
    for line in sockets.split(|b| *b == b'\n') {
        let Ok(line) = std::str::from_utf8(line) else {
            continue;
        };
        let mut fields = line.split_ascii_whitespace();
        let flags = fields.nth(3);
        let kind = fields.next();
        let Some(suffix) = fields.nth(2).and_then(|s| s.strip_prefix(&marker)) else {
            continue;
        };
        if flags == Some("00010000") && kind == Some("0005") && valid_id(suffix) {
            ids.push(suffix);
        } else if kind == Some("0002") {
            if let Some((id, name)) = suffix.strip_prefix("n.").and_then(|s| s.split_once('.')) {
                if valid_id(id) && valid_name(name) {
                    names.insert(id, name);
                }
            }
        }
    }
    ids.sort_unstable();
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(4);
    for id in ids {
        let info = if std::time::Instant::now() < deadline {
            client::info(id).ok()
        } else {
            None
        };
        let name = info
            .as_ref()
            .and_then(|item| item.name.as_deref())
            .or_else(|| names.get(id).copied());
        match name {
            // Preserve the V1 ID line, older clients ignore the metadata line.
            Some(name) if managed => println!("{id}\nNAME {id} {name}"),
            Some(name) => println!("{id}\t{name}"),
            None => println!("{id}"),
        }
        if let Some(item) = info {
            println!(
                "INFO {id} {} {} {}",
                item.created, item.activity, item.attached
            );
        }
    }
    Ok(0)
}

pub fn run() -> io::Result<u8> {
    let args: Vec<_> = std::env::args().skip(1).collect();
    let managed = args.first().is_some_and(|arg| arg == "--client");
    let args = &args[usize::from(managed)..];
    match args {
        [op] if !managed && (op == "--version" || op == "-V") => {
            println!(concat!("lazyterm-agent ", env!("CARGO_PKG_VERSION")));
            Ok(0)
        }
        [op, tail @ ..] if (op == "new" || op == "new-detached") && tail.len() <= 1 => {
            let name = tail.first().map(String::as_str);
            if name.is_some_and(|n| !valid_name(n)) {
                return Err(io::Error::other("invalid session name"));
            }
            let mut bytes = [0; 8];
            std::fs::File::open("/dev/urandom")?.read_exact(&mut bytes)?;
            let id = format!("{:016x}", u64::from_ne_bytes(bytes));
            if op == "new-detached" {
                client::create_detached(&id, name)?;
                println!("LAZYTERM_CREATED {id}");
                return Ok(0);
            }
            client::enter(&id, true, managed, name, false)
        }
        [op, id, name] if op == "rename" => {
            if !valid_id(id) || !valid_name(name) {
                return Err(io::Error::other("invalid session ID or name"));
            }
            client::rename(id, name)?;
            println!("LAZYTERM_RENAMED {id} {name}");
            Ok(0)
        }
        [op, id] if op == "kill" => {
            client::terminate(id)?;
            println!("LAZYTERM_ENDED {id}");
            Ok(0)
        }
        [op, id] if op == "attach" => client::enter(id, false, managed, None, false),
        [op, id, option] if op == "attach" && option == "--takeover" => {
            client::enter(id, false, managed, None, true)
        }
        [op] if op == "list" => {
            if managed {
                println!("LAZYTERM_AGENT_V1");
                println!(concat!("VERSION ", env!("CARGO_PKG_VERSION")));
            }
            list(managed)
        }
        [op, id, tail @ ..]
            if !managed
                && (op == "__host" || op == "__detached")
                && tail.len() <= 1
                && valid_id(id) =>
        {
            let name = tail.first().map(String::as_str);
            if name.is_some_and(|n| !valid_name(n)) {
                return Err(io::Error::other("invalid session name"));
            }
            host::run(id, name, op == "__detached")
        }
        _ => {
            eprintln!("Usage: lazyterm-agent --version | new [name] | new-detached [name] | list | attach <id> [--takeover] | rename <id> <name> | kill <id>\nDetach with Ctrl+].");
            Ok(if args.is_empty() || args == ["--help"] || args == ["-h"] {
                0
            } else {
                2
            })
        }
    }
}
