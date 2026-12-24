use super::{address, recv, same_user, send, wait, DATA, ERROR, EXIT, FRAME, READY, SIZE};
use nix::errno::Errno;
use nix::libc;
use nix::poll::{PollFd, PollFlags as Events};
use nix::sys::signal::{SigSet, Signal};
use nix::sys::signalfd::SignalFd;
use nix::sys::socket::{self, AddressFamily, SockFlag, SockType};
use nix::sys::termios::{self, SetArg, Termios};
use nix::unistd::{self, setsid};
use std::io::{self, Write};
use std::os::fd::{AsFd, AsRawFd, OwnedFd};
use std::os::unix::process::CommandExt;
use std::process::{Command, Stdio};

struct RawTerminal(Termios);

impl RawTerminal {
    fn enter(original: Termios) -> io::Result<Self> {
        let mut raw = original.clone();
        termios::cfmakeraw(&mut raw);
        termios::tcsetattr(io::stdin(), SetArg::TCSANOW, &raw)?;
        Ok(Self(original))
    }
}

impl Drop for RawTerminal {
    fn drop(&mut self) {
        let _ = termios::tcsetattr(io::stdin(), SetArg::TCSANOW, &self.0);
    }
}

fn size() -> io::Result<[u8; 5]> {
    let mut size = libc::winsize {
        ws_row: 0,
        ws_col: 0,
        ws_xpixel: 0,
        ws_ypixel: 0,
    };
    // SAFETY: TIOCGWINSZ writes one winsize into the provided storage.
    Errno::result(unsafe { libc::ioctl(0, libc::TIOCGWINSZ, &mut size) })?;
    let [rh, rl] = size.ws_row.to_be_bytes();
    let [ch, cl] = size.ws_col.to_be_bytes();
    Ok([SIZE, rh, rl, ch, cl])
}

fn start(id: &str, name: Option<&str>, detached: bool) -> io::Result<OwnedFd> {
    let (local, remote) = socket::socketpair(
        AddressFamily::Unix,
        SockType::SeqPacket,
        None,
        SockFlag::SOCK_CLOEXEC,
    )?;
    let dimensions = if detached {
        [SIZE, 0, 24, 0, 80]
    } else {
        size()?
    };
    send(&local, &dimensions)?;
    let mut command = Command::new(std::env::current_exe()?);
    command
        .args([if detached { "__detached" } else { "__host" }, id])
        .args(name)
        .stdin(Stdio::from(remote))
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    // SAFETY: setsid is async-signal-safe. The host must outlive the SSH terminal.
    unsafe {
        command.pre_exec(|| {
            setsid()?;
            Ok(())
        });
    }
    command.spawn()?;
    Ok(local)
}

fn connect(addr: socket::UnixAddr) -> io::Result<OwnedFd> {
    let fd = socket::socket(
        AddressFamily::Unix,
        SockType::SeqPacket,
        SockFlag::SOCK_CLOEXEC | SockFlag::SOCK_NONBLOCK,
        None,
    )?;
    socket::connect(fd.as_raw_fd(), &addr).map_err(|err| match err {
        Errno::ECONNREFUSED => io::Error::other("session not found or already ended"),
        _ => err.into(),
    })?;
    if !same_user(&fd) {
        return Err(io::Error::other("session belongs to another user"));
    }
    Ok(fd)
}

pub struct Info {
    pub created: u64,
    pub activity: u64,
    pub attached: u8,
    pub name: Option<String>,
}

fn response(link: &OwnedFd, timeout: u16) -> io::Result<Vec<u8>> {
    let [event] = wait([PollFd::new(link.as_fd(), Events::POLLIN)], Some(timeout))?;
    if !event.contains(Events::POLLIN) {
        return Err(io::Error::other("agent control request failed"));
    }
    let mut packet = [0; FRAME];
    let n = recv(link, &mut packet)?;
    if let [ERROR, msg @ ..] = &packet[..n] {
        return Err(io::Error::other(String::from_utf8_lossy(msg).into_owned()));
    }
    Ok(packet[..n].to_vec())
}

fn control(id: &str, op: u8) -> io::Result<OwnedFd> {
    let link = connect(super::control_address(id)?)
        .map_err(|_| io::Error::other("session control unavailable"))?;
    send(&link, &[op])?;
    Ok(link)
}

pub fn info(id: &str) -> io::Result<Info> {
    let bytes = response(&control(id, super::INFO)?, 150)?;
    if bytes.len() < 18 || bytes[0] != super::INFO || bytes[17] > 1 {
        return Err(io::Error::other("invalid session state"));
    }
    let name = std::str::from_utf8(&bytes[18..])
        .ok()
        .filter(|s| super::valid_name(s));
    Ok(Info {
        created: u64::from_be_bytes(bytes[1..9].try_into().unwrap()),
        activity: u64::from_be_bytes(bytes[9..17].try_into().unwrap()),
        attached: bytes[17],
        name: name.map(str::to_owned),
    })
}

pub fn create_detached(id: &str, name: Option<&str>) -> io::Result<()> {
    if response(&start(id, name, true)?, 5000)? != [READY] {
        return Err(io::Error::other("session creation not confirmed"));
    }
    Ok(())
}

pub fn rename(id: &str, name: &str) -> io::Result<()> {
    let link = connect(super::control_address(id)?)
        .map_err(|_| io::Error::other("session control unavailable"))?;
    let mut packet = vec![super::RENAME];
    packet.extend_from_slice(name.as_bytes());
    send(&link, &packet)?;
    let reply = response(&link, 5000)?;
    if reply.is_empty() {
        return Err(io::Error::other("session rename unsupported"));
    }
    if reply != packet {
        return Err(io::Error::other("session rename not confirmed"));
    }
    Ok(())
}

pub fn terminate(id: &str) -> io::Result<()> {
    if response(&control(id, super::KILL)?, 5000)? != [super::KILL] {
        return Err(io::Error::other("session termination not confirmed"));
    }
    Ok(())
}

pub fn enter(
    id: &str,
    create: bool,
    managed: bool,
    name: Option<&str>,
    takeover: bool,
) -> io::Result<u8> {
    let original = termios::tcgetattr(io::stdin())?;
    if !unistd::isatty(io::stdout())? || unistd::tcgetpgrp(io::stdin())? != unistd::getpgrp() {
        return Err(io::Error::other(
            "a foreground interactive terminal is required",
        ));
    }
    let mut link = if create {
        start(id, name, false)?
    } else {
        connect(address(id)?)?
    };
    let mut greeting = response(&link, 10000);
    if takeover
        && greeting
            .as_ref()
            .is_err_and(|e| e.to_string() == "session is already attached")
    {
        link = control(id, super::TAKEOVER)?;
        greeting = response(&link, 5000);
    }
    if greeting? != [READY] {
        return Err(io::Error::other("host refused the attachment"));
    }

    let mut mask = SigSet::empty();
    for signal in [
        Signal::SIGWINCH,
        Signal::SIGHUP,
        Signal::SIGTERM,
        Signal::SIGINT,
        Signal::SIGQUIT,
        Signal::SIGTSTP,
    ] {
        mask.add(signal);
    }
    mask.thread_block()?;
    let signals = SignalFd::new(&mask)?;
    if !managed {
        eprintln!("Session {id}  (Ctrl+] to detach)");
    }
    let raw = RawTerminal::enter(original)?;
    if managed {
        writeln!(io::stdout(), "LAZYTERM_AGENT_V1 {id}")?;
        io::stdout().flush()?;
    }
    let result = relay(&link, signals);
    drop(link);
    drop(raw);
    if !matches!(result, Ok(Some(_))) {
        // A detached full-screen program cannot reset the outer emulator.
        // Cancel any incomplete escape, leave mouse/paste modes and restore
        // the main screen and cursor without erasing scrollback.
        let mut out = io::stdout().lock();
        let _ =
            out.write_all(b"\x18\x1b[?1000;1002;1003;1004;1006;2004l\x1b[?1049l\x1b[0m\x1b[?25h");
        let _ = out.flush();
    }
    // Reserved SSH exit statuses distinguish deliberate detach from shell exit.
    if managed {
        return Ok(if result?.is_none() { 42 } else { 0 });
    }
    if matches!(result, Ok(None)) {
        eprintln!("\r\nDetached. Resume with: lazyterm-agent attach {id}");
    }
    Ok(result?.unwrap_or(0))
}

fn relay(link: &OwnedFd, signals: SignalFd) -> io::Result<Option<u8>> {
    let stdin = io::stdin();
    let mut out = io::stdout().lock();
    let mut pending = Vec::new();
    let mut resize = true;
    let mut frame = [0; FRAME];
    loop {
        if resize && pending.is_empty() {
            pending.extend_from_slice(&size()?);
            resize = false;
        }
        let writing = !pending.is_empty();
        let [sock, input, signal] = wait(
            [
                PollFd::new(
                    link.as_fd(),
                    if writing {
                        Events::POLLIN | Events::POLLOUT
                    } else {
                        Events::POLLIN
                    },
                ),
                PollFd::new(
                    stdin.as_fd(),
                    if writing {
                        Events::empty()
                    } else {
                        Events::POLLIN
                    },
                ),
                PollFd::new(signals.as_fd(), Events::POLLIN),
            ],
            None,
        )?;
        if !signal.is_empty() {
            match signals.read_signal()? {
                Some(info) if info.ssi_signo == libc::SIGWINCH as u32 => resize = true,
                _ => return Ok(None),
            }
        }
        if sock.intersects(Events::POLLIN | Events::POLLHUP | Events::POLLERR) {
            let n = match recv(link, &mut frame) {
                Err(Errno::ECONNRESET) => return Ok(None),
                result => result?,
            };
            match &frame[..n] {
                [DATA, bytes @ ..] => {
                    out.write_all(bytes)?;
                    out.flush()?;
                }
                [] | [super::DETACHED] => return Ok(None),
                [EXIT, code] => return Ok(Some(*code)),
                _ => return Err(io::Error::other("session host disconnected")),
            }
        }
        if sock.contains(Events::POLLOUT) {
            match send(link, &pending) {
                Ok(()) => pending.clear(),
                Err(Errno::EAGAIN) => {}
                Err(Errno::EPIPE | Errno::ECONNRESET) => return Ok(None),
                Err(e) => return Err(e.into()),
            }
        }
        if input.intersects(Events::POLLHUP | Events::POLLERR) {
            return Ok(None);
        }
        if input.contains(Events::POLLIN) {
            let n = unistd::read(&stdin, &mut frame[1..])?;
            if n == 0 || frame[1..=n].contains(&0x1d) {
                return Ok(None);
            }
            frame[0] = DATA;
            pending.extend_from_slice(&frame[..=n]);
        }
    }
}
