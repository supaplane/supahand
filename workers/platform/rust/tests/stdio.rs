use std::io::Write;
use std::process::{Command, Output, Stdio};

fn run(bytes: &[u8]) -> Output {
    let mut child = Command::new(env!("CARGO_BIN_EXE_supahand-platform"))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    child.stdin.take().unwrap().write_all(bytes).unwrap();
    child.wait_with_output().unwrap()
}

#[test]
fn idle_launch_exits_quietly_on_eof() {
    let output = run(b"");
    assert!(output.status.success());
    assert!(output.stdout.is_empty() && output.stderr.is_empty());
}

#[test]
fn invalid_input_terminates_without_echo_or_dispatch() {
    for input in [
        b"{\"version\":1,\"epoch\":0,\"revision\":1,\"operation\":\"click\"}\n".as_slice(),
        &[b'x'; 1025],
        b"{\xff}\n",
    ] {
        let output = run(input);
        assert!(!output.status.success());
        assert!(output.stdout.is_empty());
    }
}
