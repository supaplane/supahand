import AppKit

/// Desktop rectangles use logical points with the origin at the top left of the
/// primary display and y increasing downwards. Core Graphics, Accessibility and
/// Electron share this space. Displays above or left of the primary are negative.
struct Rect: Codable, Equatable {
  var x: Double
  var y: Double
  var width: Double
  var height: Double

  init(_ rect: CGRect) {
    x = rect.origin.x
    y = rect.origin.y
    width = rect.width
    height = rect.height
  }
  var cg: CGRect { CGRect(x: x, y: y, width: width, height: height) }
  var isValid: Bool {
    [x, y, width, height].allSatisfy { $0.isFinite && abs($0) <= 1_000_000 } && width > 0
      && height > 0
  }
}

/// AppKit measures upwards from the bottom left of the primary display.
func appKitFrame(_ rect: CGRect, primaryHeight: CGFloat) -> CGRect {
  CGRect(x: rect.minX, y: primaryHeight - rect.maxY, width: rect.width, height: rect.height)
}

struct Failure: Error, Equatable {
  let code: String
  init(_ code: String) { self.code = code }
}

struct Permissions: Encodable {
  // Neither call displays a prompt.
  let accessibility = AXIsProcessTrusted()
  let screenRecording = CGPreflightScreenCaptureAccess()
}

struct Display: Encodable {
  let id: UInt32
  let bounds: Rect
  let scale: Double
  let rotation: Double
  let primary: Bool
}

func displays() -> [Display] {
  var ids = [CGDirectDisplayID](repeating: 0, count: 32)
  var count: UInt32 = 0
  guard CGGetActiveDisplayList(UInt32(ids.count), &ids, &count) == .success else { return [] }
  return ids.prefix(Int(count)).compactMap { id in
    guard let mode = CGDisplayCopyDisplayMode(id), mode.width > 0 else { return nil }
    return Display(
      id: id, bounds: Rect(CGDisplayBounds(id)),
      scale: Double(mode.pixelWidth) / Double(mode.width),
      rotation: CGDisplayRotation(id), primary: CGDisplayIsMain(id) != 0)
  }
}

struct Window: Encodable {
  let id: UInt32
  let pid: Int32
  let app: String
  let bounds: Rect
  let layer: Int

  init?(_ info: [String: Any]) {
    guard let id = info[kCGWindowNumber as String] as? UInt32,
      let pid = info[kCGWindowOwnerPID as String] as? Int32,
      let layer = info[kCGWindowLayer as String] as? Int,
      let box = info[kCGWindowBounds as String] as? NSDictionary,
      let bounds = CGRect(dictionaryRepresentation: box), Rect(bounds).isValid
    else { return nil }
    self.id = id
    self.pid = pid
    self.layer = layer
    self.bounds = Rect(bounds)
    app = String((info[kCGWindowOwnerName as String] as? String ?? "").prefix(128))
  }
}

/// Front to back. Titles stay out because reading them needs Screen Recording.
func windows(excluding excluded: Set<UInt32>) -> [Window] {
  let list =
    CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID)
    as? [[String: Any]] ?? []
  return list.compactMap(Window.init).filter { $0.layer == 0 && !excluded.contains($0.id) }
}

func window(_ id: UInt32) -> Window? {
  let list = CGWindowListCopyWindowInfo(.optionIncludingWindow, id) as? [[String: Any]] ?? []
  return list.compactMap(Window.init).first { $0.id == id }
}
