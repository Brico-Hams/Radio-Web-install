use std::io::{self, BufReader, Read, Write};
use std::net::{SocketAddr, SocketAddrV4, TcpListener, TcpStream};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

const IO_TIMEOUT: Duration = Duration::from_millis(750);
const CLIENT_TIMEOUT: Duration = Duration::from_secs(30);
const MAX_CLIENTS: usize = 4;

fn reply_count(command: &str) -> Option<usize> {
    match command {
        "f" | "t" | "v" | "l STRENGTH" => Some(1),
        "m" | "s" => Some(2),
        _ => None,
    }
}

fn read_line(socket: &mut BufReader<TcpStream>, timeout: Duration) -> io::Result<Option<String>> {
    let deadline = Instant::now() + timeout;
    let mut bytes = Vec::new();
    loop {
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            return Err(io::Error::from(io::ErrorKind::TimedOut));
        }
        socket.get_ref().set_read_timeout(Some(remaining))?;
        let mut byte = [0];
        match socket.read(&mut byte)? {
            0 if bytes.is_empty() => return Ok(None),
            0 => return Err(io::Error::from(io::ErrorKind::UnexpectedEof)),
            _ if byte[0] == b'\n' => {
                if bytes.last() == Some(&b'\r') {
                    bytes.pop();
                }
                if bytes.iter().all(|byte| (b' '..=b'~').contains(byte)) {
                    return Ok(String::from_utf8(bytes).ok());
                }
                return Err(io::Error::from(io::ErrorKind::InvalidData));
            }
            _ if bytes.len() < 256 => bytes.push(byte[0]),
            _ => return Err(io::Error::from(io::ErrorKind::InvalidData)),
        }
    }
}

fn query(upstream: SocketAddr, command: &str, count: usize) -> io::Result<String> {
    let mut connection = TcpStream::connect_timeout(&upstream, IO_TIMEOUT)?;
    connection.set_write_timeout(Some(IO_TIMEOUT))?;
    connection.write_all(format!("{command}\n").as_bytes())?;
    let mut reader = BufReader::new(connection);
    let mut reply = String::new();
    for index in 0..count {
        let line = read_line(&mut reader, IO_TIMEOUT)?
            .filter(|line| !line.trim().is_empty())
            .ok_or(io::ErrorKind::InvalidData)?;
        if let Some(code) = line.strip_prefix("RPRT ") {
            if index == 0 && code.parse::<i32>().is_ok_and(|value| value < 0) {
                return Ok(line + "\n");
            }
            return Err(io::Error::from(io::ErrorKind::InvalidData));
        }
        reply.push_str(&line);
        reply.push('\n');
    }
    Ok(reply)
}

fn serve_client(connection: TcpStream, upstream: SocketAddr) -> io::Result<()> {
    connection.set_write_timeout(Some(IO_TIMEOUT))?;
    let mut reader = BufReader::new(connection);
    while let Some(command) = read_line(&mut reader, CLIENT_TIMEOUT)? {
        let reply = match reply_count(&command) {
            Some(count) => query(upstream, &command, count).unwrap_or_else(|_| "RPRT -5\n".into()),
            None => "RPRT -11\n".into(),
        };
        reader.get_mut().write_all(reply.as_bytes())?;
    }
    Ok(())
}

struct ClientSlot(Arc<AtomicUsize>);

impl Drop for ClientSlot {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::Relaxed);
    }
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let arguments: Vec<_> = std::env::args().skip(1).collect();
    let [port, upstream] = arguments.as_slice() else {
        return Err("Usage: radicodex-rx-bridge <loopback-port> <private-ipv4:rigctld-port>".into());
    };
    let port: u16 = port.parse()?;
    let upstream: SocketAddrV4 = upstream.parse()?;
    if port < 1024 || matches!(port, 4532 | 4533) || upstream.port() == 0 ||
        !(upstream.ip().is_loopback() || upstream.ip().is_private()) ||
        (upstream.ip().is_loopback() && upstream.port() == port) {
        return Err("Invalid listener or upstream endpoint".into());
    }
    let listener = TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], port)))?;
    let active = Arc::new(AtomicUsize::new(0));
    for connection in listener.incoming() {
        let connection = connection?;
        if active.load(Ordering::Relaxed) >= MAX_CLIENTS {
            continue;
        }
        active.fetch_add(1, Ordering::Relaxed);
        let slot = ClientSlot(Arc::clone(&active));
        thread::Builder::new().spawn(move || {
            let _slot = slot;
            let _ = serve_client(connection, SocketAddr::V4(upstream));
        })?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::BufRead;

    #[test]
    fn reads_state_and_refuses_mutations_without_contacting_upstream() {
        let radio = TcpListener::bind("127.0.0.1:0").unwrap();
        let upstream = radio.local_addr().unwrap();
        let rig = thread::spawn(move || {
            for (expected, reply) in [("f\n", "14074000\n"), ("m\n", "USB\n2400\n")] {
                let mut stream = BufReader::new(radio.accept().unwrap().0);
                let mut request = String::new();
                stream.read_line(&mut request).unwrap();
                assert_eq!(request, expected);
                stream.get_mut().write_all(reply.as_bytes()).unwrap();
            }
        });
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let client = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
        client.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
        let bridge = thread::spawn(move || serve_client(listener.accept().unwrap().0, upstream).unwrap());
        let mut client = BufReader::new(client);
        client.get_mut().write_all(b"T 1\nF 7100000\nW TX;\nf\nm\n").unwrap();
        for expected in ["RPRT -11\n", "RPRT -11\n", "RPRT -11\n", "14074000\n", "USB\n", "2400\n"] {
            let mut response = String::new();
            client.read_line(&mut response).unwrap();
            assert_eq!(response, expected);
        }
        drop(client);
        bridge.join().unwrap();
        rig.join().unwrap();
    }
}
