use super::{address, recv, same_user, send, wait, DATA, ERROR, EXIT, FRAME, READY, SIZE};
use super::{DETACHED, INFO, KILL, RENAME, TAKEOVER};
use nix::errno::Errno;
use nix::fcntl::{fcntl, FcntlArg, FdFlag, OFlag};
use nix::libc;
use nix::poll::{PollFd, PollFlags as Events};
use nix::pty::{openpty, Winsize};
use nix::sys::signal::{killpg, Signal};
use nix::sys::socket::{self, AddressFamily, Backlog, SockFlag, SockType};
use nix::unistd::{self, setsid};
use sha2::{Digest, Sha256};
use std::collections::VecDeque;
use std::io;
use std::os::fd::{AsFd, AsRawFd, FromRawFd, OwnedFd};
use std::os::unix::process::{CommandExt, ExitStatusExt};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};
use std::time::{SystemTime, UNIX_EPOCH};

fn dimensions(frame: &[u8]) -> Option<Winsize> {
    let &[SIZE, rh, rl, ch, cl] = frame else {
        return None;
    };
    let rows = u16::from_be_bytes([rh, rl]);
    let cols = u16::from_be_bytes([ch, cl]);
    Some(Winsize {
        ws_row: if rows == 0 { 24 } else { rows },
        ws_col: if cols == 0 { 80 } else { cols },
        ws_xpixel: 0,
        ws_ypixel: 0,
    })
}

fn spawn_shell(size: &Winsize) -> io::Result<(OwnedFd, Child)> {
    let pty = openpty(size, None)?;
    for fd in [&pty.master, &pty.slave] {
        fcntl(fd, FcntlArg::F_SETFD(FdFlag::FD_CLOEXEC))?;
    }
    fcntl(&pty.master, FcntlArg::F_SETFL(OFlag::O_NONBLOCK))?;
    let shell = std::env::var_os("SHELL")
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "/bin/sh".into());
    let mut command = Command::new(shell);
    if std::env::var("TERM").map_or(true, |term| term.is_empty() || term == "dumb") {
        command.env("TERM", "xterm-256color");
    }
    command
        .arg("-i")
        .stdin(Stdio::from(pty.slave.try_clone()?))
        .stdout(Stdio::from(pty.slave.try_clone()?))
        .stderr(Stdio::from(pty.slave));
    // SAFETY: after stdio setup, only perform setsid and the controlling-tty ioctl.
    // fd 0 is the PTY slave and this child has its own session.
    unsafe {
        command.pre_exec(|| {
            setsid()?;
            Errno::result(libc::ioctl(0, libc::TIOCSCTTY, 0))?;
            Ok(())
        });
    }
    Ok((pty.master, command.spawn()?))
}

fn listen(addr: socket::UnixAddr) -> io::Result<OwnedFd> {
    let listener = socket::socket(
        AddressFamily::Unix,
        SockType::SeqPacket,
        SockFlag::SOCK_CLOEXEC | SockFlag::SOCK_NONBLOCK,
        None,
    )?;
    socket::bind(listener.as_raw_fd(), &addr)?;
    socket::listen(&listener, Backlog::new(8)?)?;
    Ok(listener)
}

fn reject(fd: &OwnedFd, reason: &str) {
    let mut packet = vec![ERROR];
    packet.extend_from_slice(reason.as_bytes());
    let _ = send(fd, &packet);
}

fn accept(listener: &OwnedFd) -> Option<OwnedFd> {
    let fd = socket::accept4(
        listener.as_raw_fd(),
        SockFlag::SOCK_CLOEXEC | SockFlag::SOCK_NONBLOCK,
    )
    .ok()?;
    // SAFETY: accept4 returned a fresh descriptor owned by this function.
    let fd = unsafe { OwnedFd::from_raw_fd(fd) };
    if !same_user(&fd) {
        return None;
    }
    Some(fd)
}

// Both addresses disappear with the host, even on abrupt termination. The
// first bind is the exclusive reservation, the second associates ID and name.
fn reserve_name(id: &str, name: &str) -> io::Result<(OwnedFd, Option<OwnedFd>)> {
    let bind = |suffix: &str| -> io::Result<OwnedFd> {
        let fd = socket::socket(
            AddressFamily::Unix,
            SockType::Datagram,
            SockFlag::SOCK_CLOEXEC,
            None,
        )?;
        let address =
            socket::UnixAddr::new_abstract(format!("{}{suffix}", super::prefix()).as_bytes())?;
        socket::bind(fd.as_raw_fd(), &address).map_err(|err| match err {
            Errno::EADDRINUSE => io::Error::other("session name already in use"),
            _ => io::Error::from(err),
        })?;
        Ok(fd)
    };
    // Preserve legacy reservations. Longer names exceed sockaddr_un; expose
    // these only via the peer-checked metadata query.
    if name.len() > 64 {
        return Ok((bind(&format!("hash.{:x}", Sha256::digest(name)))?, None));
    }
    Ok((
        bind(&format!("name.{name}"))?,
        Some(bind(&format!("n.{id}.{name}"))?),
    ))
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

const HISTORY_ROWS: usize = 500;

struct Session<'a> {
    id: &'a str,
    name: Option<String>,
    reservation: Option<(OwnedFd, Option<OwnedFd>)>,
    created: u64,
    activity: u64,
    terminal: vt100::Parser,
    escaped: bool,
    in_osc: bool,
}

impl Session<'_> {
    fn rename(&mut self, fd: &OwnedFd, packet: &[u8]) {
        let Some(name) = std::str::from_utf8(&packet[1..])
            .ok()
            .filter(|s| super::valid_name(s))
        else {
            reject(fd, "invalid session name");
            return;
        };
        if self.name.as_deref() != Some(name) {
            // A failed bind leaves both the old reservation and PTY untouched.
            match reserve_name(self.id, name) {
                Ok(next) => {
                    self.reservation = Some(next);
                    self.name = Some(name.to_owned());
                }
                Err(error) => {
                    reject(fd, &error.to_string());
                    return;
                }
            }
        }
        let _ = send(fd, packet);
    }

    fn report(&self, fd: &OwnedFd, attached: bool) {
        let mut reply = vec![INFO];
        reply.extend_from_slice(&self.created.to_be_bytes());
        reply.extend_from_slice(&self.activity.to_be_bytes());
        reply.push(u8::from(attached));
        reply.extend_from_slice(self.name.as_deref().unwrap_or_default().as_bytes());
        let _ = send(fd, &reply);
    }

    fn record(&mut self, data: &[u8]) {
        // OSC payloads are irrelevant to cell state and may have no length
        // limit or terminator. Keep them out of the parser even across reads.
        let mut start = 0;
        for (i, &byte) in data.iter().enumerate() {
            if self.in_osc {
                if matches!(byte, 7 | 24 | 26 | 27) {
                    self.in_osc = false;
                    start = i;
                }
            } else if self.escaped && byte == b']' {
                self.terminal.process(&data[start..i]);
                self.terminal.process(b"\x18");
                self.in_osc = true;
            }
            self.escaped = byte == 27;
        }
        if !self.in_osc {
            self.terminal.process(&data[start..]);
        }
    }

    fn resize(&mut self, size: &Winsize) {
        let screen = self.terminal.screen_mut();
        let rows = size.ws_row.clamp(2, 200);
        let overflow = (screen.cursor_position().0 + 1).saturating_sub(rows);
        if overflow > 0 && !screen.alternate_screen() {
            // Preserve the prompt when a shorter client attaches. Feed the
            // scroll to a separate parser so split PTY sequences stay intact.
            let mut adjust = vt100::Parser::new(2, 2, 0);
            std::mem::swap(screen, adjust.screen_mut());
            adjust.process(format!("\x1b[{overflow}S\x1b[{overflow}A").as_bytes());
            std::mem::swap(screen, adjust.screen_mut());
        }
        screen.set_size(rows, size.ws_col.clamp(2, 512));
    }

    fn restore_main(screen: &mut vt100::Screen, bytes: &mut Vec<u8>) {
        let (height, width) = screen.size();
        screen.set_scrollback(HISTORY_ROWS);
        let mut remaining = screen.scrollback();
        if remaining > 0 {
            bytes.extend_from_slice(b"\x1b[H");
            while remaining > 0 {
                let count = remaining.min(height as usize);
                for row in screen.rows(0, width).take(count) {
                    bytes.extend_from_slice(row.as_bytes());
                    bytes.extend_from_slice(b"\r\n");
                }
                remaining -= count;
                screen.set_scrollback(remaining);
            }
            // Move the last history row above the viewport before the
            // formatted screen clears the visible cells.
            bytes.extend(std::iter::repeat_n(b'\n', usize::from(height - 1)));
        }
        bytes.extend(screen.state_formatted());
    }

    fn restore(&mut self, output: &mut VecDeque<Vec<u8>>) {
        // Only serialize parsed cells and modes. Restore the normal buffer
        // beneath full-screen programs without touching their live state.
        let screen = self.terminal.screen_mut();
        let mut bytes = Vec::new();
        if screen.alternate_screen() {
            let mut main = vt100::Parser::new(2, 2, 0);
            *main.screen_mut() = screen.clone();
            main.process(b"\x1b[?1049l");
            Self::restore_main(main.screen_mut(), &mut bytes);
            bytes.extend_from_slice(b"\x1b[?1049h");
            bytes.extend(screen.state_formatted());
        } else {
            Self::restore_main(screen, &mut bytes);
        }
        for chunk in bytes.chunks(FRAME - 1) {
            let mut packet = vec![DATA];
            packet.extend_from_slice(chunk);
            output.push_back(packet);
        }
    }
}

fn control_request(listener: &OwnedFd) -> Option<(OwnedFd, Vec<u8>)> {
    let fd = accept(listener)?;
    let [events] = wait([PollFd::new(fd.as_fd(), Events::POLLIN)], Some(100)).ok()?;
    if !events.contains(Events::POLLIN) {
        return None;
    }
    let mut packet = [0; 129];
    let n = recv(&fd, &mut packet).ok()?;
    if n == 0 || (n != 1 && packet[0] != RENAME) {
        return None;
    }
    Some((fd, packet[..n].to_vec()))
}

pub fn run(id: &str, name: Option<&str>, detached: bool) -> io::Result<u8> {
    // The foreground process hands off a private socketpair endpoint via stdin.
    let initial = io::stdin().as_fd().try_clone_to_owned()?;
    unistd::dup2_stdin(std::fs::File::open("/dev/null")?)?;
    if !same_user(&initial) {
        return Err(io::Error::other("invalid host channel"));
    }
    let mut packet = [0; FRAME];
    let length = recv(&initial, &mut packet)?;
    let size = dimensions(&packet[..length])
        .ok_or_else(|| io::Error::other("missing initial terminal size"))?;
    let reservation = name
        .map(|value| reserve_name(id, value))
        .transpose()
        .inspect_err(|e| reject(&initial, &e.to_string()))?;
    let control =
        listen(super::control_address(id)?).inspect_err(|e| reject(&initial, &e.to_string()))?;
    let listener = listen(address(id)?).inspect_err(|e| reject(&initial, &e.to_string()))?;
    let (master, mut shell) =
        spawn_shell(&size).inspect_err(|e| reject(&initial, &e.to_string()))?;
    let peer = send(&initial, &[READY])
        .ok()
        .filter(|_| !detached)
        .map(|_| initial);
    let created = now();
    let mut session = Session {
        id,
        name: name.map(str::to_owned),
        reservation,
        created,
        activity: created,
        terminal: vt100::Parser::new(
            size.ws_row.clamp(2, 200),
            size.ws_col.clamp(2, 512),
            HISTORY_ROWS,
        ),
        escaped: false,
        in_osc: false,
    };
    let result = serve(&listener, &control, &master, &mut shell, peer, &mut session);
    drop(listener);
    drop(control);
    drop(session);
    drop(master);
    if shell.try_wait()?.is_none() {
        shell.kill()?;
        shell.wait()?;
    }
    if let Some(request) = result? {
        send(&request, &[KILL])?;
    }
    Ok(0)
}

fn serve(
    listener: &OwnedFd,
    control: &OwnedFd,
    master: &OwnedFd,
    shell: &mut Child,
    mut peer: Option<OwnedFd>,
    session: &mut Session,
) -> io::Result<Option<OwnedFd>> {
    let mut input = Vec::new();
    let mut output = VecDeque::new();
    let mut redraw = false;
    let mut frame = [0; FRAME];
    let mut exited_at = None;
    loop {
        // A descendant can keep the slave open after the shell exits. Allow
        // final output to drain without letting it keep the session alive.
        let status = shell.try_wait()?;
        let closing = status.is_some();
        if closing {
            exited_at.get_or_insert_with(Instant::now);
        }
        // Only screen restoration queues more than one frame. Otherwise drain the
        // PTY continuously so detached programs cannot block on their output.
        let mut pty_events = if output.is_empty() {
            Events::POLLIN
        } else {
            Events::empty()
        };
        if !input.is_empty() {
            pty_events |= Events::POLLOUT;
        }
        let mut peer_events = if input.is_empty() {
            Events::POLLIN
        } else {
            Events::empty()
        };
        if !output.is_empty() {
            peer_events |= Events::POLLOUT;
        }
        let (terminal, incoming, management, client) = {
            let tty = PollFd::new(master.as_fd(), pty_events);
            let server = PollFd::new(listener.as_fd(), Events::POLLIN);
            let manager = PollFd::new(control.as_fd(), Events::POLLIN);
            if let Some(fd) = &peer {
                let [t, s, m, c] = wait(
                    [tty, server, manager, PollFd::new(fd.as_fd(), peer_events)],
                    Some(500),
                )?;
                (t, s, m, c)
            } else {
                let [t, s, m] = wait([tty, server, manager], Some(500))?;
                (t, s, m, Events::empty())
            }
        };

        if let Some(fd) = &peer {
            if !handle_peer(
                fd,
                client,
                master,
                &mut input,
                &mut output,
                &mut redraw,
                session,
            ) {
                peer = None;
                input.clear();
                output.clear();
            }
        }
        if incoming.contains(Events::POLLIN) {
            if let Some(fd) = accept(listener) {
                if closing || peer.is_some() {
                    reject(&fd, "session is already attached");
                } else if send(&fd, &[READY]).is_ok() {
                    peer = Some(fd);
                    redraw = true;
                }
            }
        }
        if management.contains(Events::POLLIN) {
            if let Some((fd, packet)) = control_request(control) {
                match packet[0] {
                    RENAME if !closing => session.rename(&fd, &packet),
                    INFO => session.report(&fd, peer.is_some()),
                    TAKEOVER if !closing && send(&fd, &[READY]).is_ok() => {
                        if let Some(previous) = peer.replace(fd) {
                            let _ = send(&previous, &[DETACHED]);
                        }
                        input.clear();
                        output.clear();
                        redraw = true;
                    }
                    KILL if !closing => {
                        if let Some(current) = peer.take() {
                            let _ = send(&current, &[EXIT, 0]);
                        }
                        if let Ok(group) = unistd::tcgetpgrp(master) {
                            if group.as_raw() > 0 {
                                let _ = killpg(group, Signal::SIGKILL);
                            }
                        }
                        return Ok(Some(fd));
                    }
                    _ => reject(&fd, "session unavailable"),
                }
            }
        }
        if terminal.contains(Events::POLLOUT) && !input.is_empty() {
            match unistd::write(master, &input) {
                Ok(n) => {
                    session.activity = now();
                    input.drain(..n);
                }
                Err(Errno::EAGAIN | Errno::EINTR | Errno::EIO) => {}
                Err(e) => return Err(e.into()),
            }
        }
        if terminal.contains(Events::POLLIN) && output.is_empty() {
            match unistd::read(master, &mut frame[1..]) {
                Ok(n) if n > 0 => {
                    session.activity = now();
                    session.record(&frame[1..=n]);
                    if let Some(fd) = &peer {
                        if redraw {
                            continue;
                        }
                        frame[0] = DATA;
                        match send(fd, &frame[..=n]) {
                            Ok(()) => {}
                            Err(Errno::EAGAIN) => output.push_back(frame[..=n].to_vec()),
                            Err(_) => {
                                peer = None;
                                input.clear();
                            }
                        }
                    }
                    if exited_at.is_none_or(|t| t.elapsed() < Duration::from_secs(1)) {
                        continue;
                    }
                }
                Ok(_) | Err(Errno::EAGAIN | Errno::EINTR | Errno::EIO) => {}
                Err(e) => return Err(e.into()),
            }
        }
        if let Some(status) = status {
            let code = status
                .code()
                .unwrap_or_else(|| 128 + status.signal().unwrap_or(0));
            if let Some(fd) = &peer {
                // Give queued restoration and final output a bounded chance to drain.
                if !output.is_empty()
                    && exited_at.is_some_and(|t| t.elapsed() < Duration::from_secs(1))
                {
                    continue;
                }
                let _ = fcntl(fd, FcntlArg::F_SETFL(OFlag::empty()));
                let _ = socket::setsockopt(
                    fd,
                    socket::sockopt::SendTimeout,
                    &nix::sys::time::TimeVal::new(1, 0),
                );
                if let Some(packet) = output.front() {
                    let _ = socket::send(fd.as_raw_fd(), packet, socket::MsgFlags::MSG_NOSIGNAL);
                }
                let _ = socket::send(
                    fd.as_raw_fd(),
                    &[EXIT, code as u8],
                    socket::MsgFlags::MSG_NOSIGNAL,
                );
            }
            return Ok(None);
        }
        if terminal.intersects(Events::POLLHUP | Events::POLLERR) {
            std::thread::sleep(Duration::from_millis(10));
        }
    }
}

fn handle_peer(
    fd: &OwnedFd,
    events: Events,
    master: &OwnedFd,
    input: &mut Vec<u8>,
    output: &mut VecDeque<Vec<u8>>,
    redraw: &mut bool,
    session: &mut Session,
) -> bool {
    if events.intersects(Events::POLLHUP | Events::POLLERR | Events::POLLNVAL) {
        return false;
    }
    if events.contains(Events::POLLOUT) {
        let Some(packet) = output.front() else {
            return false;
        };
        match send(fd, packet) {
            Ok(()) => {
                output.pop_front();
            }
            Err(Errno::EAGAIN) => {}
            Err(_) => return false,
        }
    }
    if events.contains(Events::POLLIN) {
        let mut packet = [0; FRAME];
        let n = match recv(fd, &mut packet) {
            Ok(n) => n,
            Err(Errno::EAGAIN) => return true,
            Err(_) => return false,
        };
        match &packet[..n] {
            [DATA, bytes @ ..] if !bytes.is_empty() => input.extend_from_slice(bytes),
            frame => {
                let Some(size) = dimensions(frame) else {
                    return false;
                };
                // SAFETY: master is live and size is a valid winsize for this ioctl.
                if unsafe { libc::ioctl(master.as_raw_fd(), libc::TIOCSWINSZ, &size) } < 0 {
                    return false;
                }
                session.resize(&size);
                // An unchanged size does not trigger a kernel redraw notification.
                if std::mem::take(redraw) {
                    session.restore(output);
                    if let Ok(group) = unistd::tcgetpgrp(master) {
                        if group.as_raw() > 0 {
                            let _ = killpg(group, Signal::SIGWINCH);
                        }
                    }
                }
            }
        }
    }
    true
}
