import AppKit
import ScreenCaptureKit

private struct Request: Decodable {
  let op: String
  let windowId: UInt32?
  let exclude: [UInt32]?
  let crop: Rect?
  let grant: String?
}

private struct Success<Result: Encodable>: Encodable {
  let ok = true
  let result: Result
}
private struct Refusal: Encodable {
  let ok = false
  let error: String
}

private let lock = NSLock()

/// Write one reply and exit. The watchdog and a late result race for the lock.
private func finish<T: Encodable>(_ value: T) -> Never {
  lock.lock()
  let encoder = JSONEncoder()
  let data =
    (try? encoder.encode(value)) ?? Data(#"{"ok":false,"error":"invalid-reply"}"#.utf8)
  try? FileHandle.standardOutput.write(contentsOf: data)
  exit(0)
}
private func refuse(_ error: Error) -> Never {
  // A grant can disappear between the preflight check and the capture.
  if (error as? SCStreamError)?.code == .userDeclined {
    finish(Refusal(error: "screen-recording-denied"))
  }
  finish(Refusal(error: (error as? Failure)?.code ?? "capture-failed"))
}

/// One bounded request on stdin, one reply on stdout, then exit. No process keeps
/// a grant, a socket or an observation between requests. No operation sends input.
@main
struct Helper {
  static func main() {
    let input = FileHandle.standardInput.readData(ofLength: 65_537)
    guard input.count <= 65_536,
      let request = try? JSONDecoder().decode(Request.self, from: input)
    else { refuse(Failure("invalid-request")) }
    let excluded = Set(request.exclude ?? [])

    switch request.op {
    case "permissions": finish(Success(result: Permissions()))
    case "displays": finish(Success(result: displays()))
    case "windows": finish(Success(result: windows(excluding: excluded)))
    case "request":
      // Call only after someone chooses this grant in Supahand.
      switch request.grant {
      case "accessibility":
        let prompt = kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String
        _ = AXIsProcessTrustedWithOptions([prompt: true] as CFDictionary)
      case "screen-recording": _ = CGRequestScreenCaptureAccess()
      default: refuse(Failure("invalid-request"))
      }
      finish(Success(result: Permissions()))
    case "controls":
      guard let id = request.windowId else { refuse(Failure("invalid-request")) }
      guard !excluded.contains(id) else { refuse(Failure("own-window")) }
      guard AXIsProcessTrusted() else { refuse(Failure("accessibility-denied")) }
      guard let target = window(id) else { refuse(Failure("target-gone")) }
      do {
        finish(
          Success(
            result: try ControlReader().read(
              windowId: id, pid: target.pid, bounds: target.bounds.cg)))
      } catch { refuse(error) }
    case "capture":
      guard let id = request.windowId, request.crop?.isValid ?? true else {
        refuse(Failure("invalid-request"))
      }
      _ = CGMainDisplayID()  // Connect to the window server before ScreenCaptureKit.
      DispatchQueue.global().asyncAfter(deadline: .now() + 0.5) {
        refuse(Failure("capture-timeout"))
      }
      Task.detached {
        do {
          finish(
            Success(
              result: try await capture(
                windowId: id, excluding: excluded, crop: request.crop?.cg)))
        } catch { refuse(error) }
      }
      dispatchMain()
    default: refuse(Failure("invalid-request"))
    }
  }
}
