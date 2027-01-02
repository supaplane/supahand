use serde::{Deserialize, Serialize};
use std::io::{self, BufRead, Read, Write};
use std::sync::mpsc::sync_channel;

const MAX_BYTES: usize = 1024; // Excludes LF. Keep in sync with packages/platform.
const MAX_SAFE: u64 = (1 << 53) - 1;

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum Operation {
    Accessibility,
    Capture,
    Microphone,
    Input,
    Focus,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Request {
    version: u8,
    epoch: u64,
    revision: u64,
    operation: Operation,
}

#[derive(Serialize)]
struct Reply {
    #[serde(flatten)]
    request: Request,
    status: &'static str,
}

fn read_request(input: &mut impl BufRead) -> io::Result<Option<Request>> {
    let mut line = Vec::new();
    let n = input
        .take(MAX_BYTES as u64 + 1)
        .read_until(b'\n', &mut line)?;
    if n == 0 {
        return Ok(None);
    }
    // Serde can also decode a struct from a positional array. Only accept objects.
    if line.pop() != Some(b'\n') || line.iter().find(|b| !b.is_ascii_whitespace()) != Some(&b'{') {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let request: Request = serde_json::from_slice(&line).map_err(|_| io::ErrorKind::InvalidData)?;
    if request.version != 1
        || request.epoch > MAX_SAFE
        || !(1..=MAX_SAFE).contains(&request.revision)
    {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok(Some(request))
}

#[cfg(target_os = "macos")]
fn check(operation: Operation) -> &'static str {
    extern "C" {
        fn accessibility_allowed() -> bool;
        fn capture_allowed() -> bool;
        fn microphone_allowed() -> bool;
        fn input_allowed() -> bool;
        fn focus_available() -> bool;
    }
    // SAFETY: the linked shim takes no arguments and returns C bool by value.
    let allowed = unsafe {
        match operation {
            Operation::Accessibility => accessibility_allowed(),
            Operation::Capture => capture_allowed(),
            Operation::Microphone => microphone_allowed(),
            Operation::Input => input_allowed(),
            Operation::Focus => {
                return if focus_available() {
                    "available"
                } else {
                    "unavailable"
                }
            }
        }
    };
    if allowed {
        "granted"
    } else {
        "denied"
    }
}

#[cfg(not(target_os = "macos"))]
fn check(operation: Operation) -> &'static str {
    match operation {
        Operation::Focus => "unavailable",
        _ => "unknown",
    }
}

fn respond(request: Request) -> io::Result<()> {
    let status = check(request.operation);
    let line = serde_json::to_vec(&Reply { request, status })?;
    if line.len() > MAX_BYTES {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut output = io::stdout().lock();
    output.write_all(&line)?;
    output.write_all(b"\n")?;
    output.flush()
}

fn main() -> io::Result<()> {
    // One bounded lane per operation. A stuck target cannot serialise the
    // permission checks behind it. Only the supervisor can replace a hung lane.
    let lanes = [
        Operation::Accessibility,
        Operation::Capture,
        Operation::Microphone,
        Operation::Input,
        Operation::Focus,
    ];
    let queues = lanes.map(|_| {
        let (tx, rx) = sync_channel(1);
        let thread = std::thread::spawn(move || {
            for request in rx {
                respond(request)?;
            }
            Ok::<_, io::Error>(())
        });
        (tx, thread)
    });
    let mut input = io::stdin().lock();
    while let Some(request) = read_request(&mut input)? {
        queues[request.operation as usize]
            .0
            .try_send(request)
            .map_err(|_| io::ErrorKind::InvalidData)?;
    }
    for (tx, thread) in queues {
        drop(tx);
        thread.join().map_err(|_| io::ErrorKind::Other)??;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    const REQUEST: &str = r#"{"version":1,"epoch":0,"revision":1,"operation":"accessibility"}"#;

    #[test]
    fn bounded_lines_and_eof() {
        let data = format!("{REQUEST:MAX_BYTES$}\n{REQUEST}\n");
        let mut input = data.as_bytes();
        assert!(read_request(&mut input).unwrap().is_some());
        assert!(read_request(&mut input).unwrap().is_some());
        assert!(read_request(&mut input).unwrap().is_none());
        let bytes = vec![b'a'; MAX_BYTES * 2];
        let mut input = bytes.as_slice();
        assert!(read_request(&mut input).is_err());
        assert_eq!(input.len(), MAX_BYTES - 1);
        assert!(read_request(&mut REQUEST.as_bytes()).is_err());
    }

    #[test]
    fn rejects_bad_schema_and_actions() {
        for line in [
            String::from("{"),
            String::from(r#"[1,0,1,"focus"]"#),
            REQUEST.replace("accessibility", "click"),
            REQUEST.replace("accessibility", "requestPermission"),
            REQUEST.replace('}', r#","grant":true}"#),
            REQUEST.replace(":0", ":9007199254740992"),
            REQUEST.replace("revision\":1", "revision\":0"),
            REQUEST.replace("version\":1", "version\":2"),
        ] {
            assert!(read_request(&mut format!("{line}\n").as_bytes()).is_err());
        }
    }

    #[test]
    fn reply_echoes_identity_without_os_access() {
        let request = read_request(&mut format!("{REQUEST}\n").as_bytes())
            .unwrap()
            .unwrap();
        let reply = serde_json::to_value(Reply {
            request,
            status: "denied",
        })
        .unwrap();
        assert_eq!(
            reply,
            serde_json::json!({"version":1,"epoch":0,"revision":1,"operation":"accessibility","status":"denied"})
        );
    }
}
