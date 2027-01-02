import AppKit

// Synthetic checks for the native layer. Nothing here sends input, reads another
// app or saves an image.
//   check logic             geometry, capture plan, control tree and timeouts
//   check windows           AppKit panel against our own window
//   check fixture           hold a synthetic window open until stdin closes
//   check hits X Y          window numbers under a desktop point, front to back
//   check describe ID       layer, bounds and frontmost app for one window
//   check pixels            find fixture colours in a PNG from stdin

var failures = 0
func expect(_ condition: @autoclosure () throws -> Bool, _ name: String) {
  let passed = (try? condition()) ?? false
  if !passed { failures += 1 }
  print("\(passed ? "ok" : "FAIL") \(name)")
}
func code(_ body: () throws -> Void) -> String? {
  do { try body() } catch { return (error as? Failure)?.code }
  return nil
}
func print(json: [String: Any]) {
  let data = try! JSONSerialization.data(withJSONObject: json, options: .sortedKeys)
  print(String(decoding: data, as: UTF8.self))
  fflush(stdout)
}

func logic() {
  let below = CGRect(x: -1920, y: -200, width: 1920, height: 1080)
  let flipped = appKitFrame(below, primaryHeight: 900)
  expect(flipped == CGRect(x: -1920, y: 20, width: 1920, height: 1080), "flip negative origin")
  expect(appKitFrame(flipped, primaryHeight: 900) == below, "flip round trip")

  let retina = try! CapturePlan(
    window: CGRect(x: 100, y: 50, width: 400, height: 300), requested: nil,
    display: CGRect(x: 0, y: 0, width: 1440, height: 900), scale: 2)
  expect(retina.pixelWidth == 800 && retina.pixelHeight == 600, "Retina crop pixels")
  let external = try! CapturePlan(
    window: CGRect(x: -1800, y: -100, width: 400, height: 300),
    requested: CGRect(x: -1700, y: -50, width: 100, height: 80), display: below, scale: 1)
  expect(
    external.source == CGRect(x: 220, y: 150, width: 100, height: 80), "external source is local")
  expect(
    external.crop == CGRect(x: -1700, y: -50, width: 100, height: 80), "external crop is global")
  expect(
    code {
      _ = try CapturePlan(
        window: CGRect(x: 0, y: 0, width: 10, height: 10),
        requested: CGRect(x: 50, y: 50, width: 5, height: 5),
        display: CGRect(x: 0, y: 0, width: 100, height: 100), scale: 2)
    } == "invalid-crop", "crop outside the window is refused")

  expect(try captureTargets(7, available: [3, 7, 9], excluding: [9]) == [7], "only the target")
  expect(
    code { _ = try captureTargets(9, available: [7, 9], excluding: [9]) } == "own-window",
    "overlay cannot be a target")
  expect(
    code { _ = try captureTargets(7, available: [9], excluding: [9]) } == "target-gone",
    "missing target is refused")

  // Stub the AX transport: each call burns its whole timeout, like a hung app.
  var clock = 0.0
  var timeouts: [Float] = []
  func stalled(after answers: Int) -> ControlReader {
    clock = 0
    timeouts = []
    return ControlReader(
      now: { clock },
      setTimeout: { _, seconds in
        timeouts.append(seconds)
        return .success
      },
      copy: { element, names in
        if timeouts.count > answers {
          clock += Double(timeouts.last!)
          return (.cannotComplete, [])
        }
        return (.success, names.map { _ in [element] as AnyObject })
      })
  }
  let bounds = CGRect(x: 0, y: 0, width: 10, height: 10)
  let hung = stalled(after: 0)
  expect(
    code { _ = try hung.read(windowId: 1, pid: 1, bounds: bounds) } == "target-unresponsive",
    "hung target reports unresponsive")
  expect(timeouts == [0.15] && clock < 0.2, "hung target costs one 150 ms call")
  let late = stalled(after: 1)
  expect(
    code { _ = try late.read(windowId: 1, pid: 1, bounds: bounds) } == "target-unresponsive",
    "target that hangs later reports unresponsive")
  expect(timeouts.count == 2, "every call sets its own timeout")
  let denied = ControlReader(copy: { _, _ in (.apiDisabled, []) })
  expect(
    code { _ = try denied.read(windowId: 1, pid: 1, bounds: bounds) } == "accessibility-denied",
    "revoked access is distinct from a hang")
}

/// A synthetic tree behind the reader's transport. Process elements stand in for
/// windows and controls because they can be created without contacting an app.
func tree() {
  let bounds = CGRect(x: -900, y: -100, width: 400, height: 300)
  func element(_ id: pid_t) -> AXUIElement { AXUIElementCreateApplication(id) }
  func place(_ rect: CGRect) -> [String: AnyObject] {
    var origin = rect.origin
    var size = rect.size
    return [
      "AXPosition": AXValueCreate(.cgPoint, &origin)!, "AXSize": AXValueCreate(.cgSize, &size)!,
    ]
  }
  func node(_ role: String, _ rect: CGRect, _ extra: [String: AnyObject] = [:]) -> [String:
    AnyObject]
  {
    place(rect).merging(["AXRole": role as AnyObject]) { $1 }.merging(extra) { $1 }
  }
  var nodes: [pid_t: [String: AnyObject]] = [
    1: ["AXWindows": [element(2), element(3)] as AnyObject],
    2: node("AXWindow", CGRect(x: 0, y: 0, width: 50, height: 50)),
    3: node(
      "AXWindow", bounds,
      ["AXChildren": [element(4), element(5), element(6), element(7), element(8)] as AnyObject]),
    4: node(
      "AXButton", CGRect(x: -880, y: -80, width: 80, height: 30),
      ["AXTitle": "Synthetic save" as AnyObject]),
    5: node(
      "AXTextField", CGRect(x: -880, y: -40, width: 80, height: 30),
      [
        "AXDescription": "Synthetic passphrase" as AnyObject,
        "AXValue": "synthetic-secret" as AnyObject, "AXEnabled": false as AnyObject,
      ]),
    // Scrolled mostly out of its window, then entirely out, then vanished.
    6: node("AXLink", CGRect(x: -520, y: 0, width: 100, height: 20)),
    7: node("AXButton", CGRect(x: 0, y: 0, width: 20, height: 20)),
  ]
  var asked: Set<String> = []
  func reader() -> ControlReader {
    ControlReader(
      setTimeout: { _, _ in .success },
      copy: { element, names in
        asked.formUnion(names)
        var id: pid_t = 0
        AXUIElementGetPid(element, &id)
        guard let found = nodes[id] else { return (.invalidUIElement, []) }
        var missing = AXError.noValue
        let gap = AXValueCreate(.axError, &missing)!
        return (.success, names.map { found[$0] ?? gap })
      })
  }
  let result = try? reader().read(windowId: 9, pid: 1, bounds: bounds)
  let controls = result?.controls ?? []
  expect(
    controls.map(\.label) == ["Synthetic save", "Synthetic passphrase", ""],
    "reads named controls and skips vanished ones")
  expect(
    controls.first?.bounds.cg == CGRect(x: -880, y: -80, width: 80, height: 30),
    "control keeps negative desktop points")
  expect(
    controls.last?.bounds.cg == CGRect(x: -520, y: 0, width: 20, height: 20),
    "control is clipped to its window")
  expect(controls.map(\.enabled) == [true, false, true], "disabled state is kept")
  expect(!asked.contains("AXValue"), "field values are never requested")

  nodes[3]!["AXChildren"] = [element(3), element(3)] as AnyObject
  let cycle = try? reader().read(windowId: 9, pid: 1, bounds: bounds)
  expect(cycle?.truncated == true, "cyclic tree stops at its budget")
  nodes[2] = nodes[3]
  expect(
    code { _ = try reader().read(windowId: 9, pid: 1, bounds: bounds) } == "ambiguous-window",
    "two windows with one frame are refused")
}

final class Fixture {
  // Desktop points. The block and button positions are relative to the content view.
  let window: NSPanel
  let overlay: OverlayPanel
  let primaryHeight = CGDisplayBounds(CGMainDisplayID()).height
  let bounds = CGRect(x: 120, y: 120, width: 420, height: 260)

  init() {
    window = NSPanel(
      contentRect: appKitFrame(bounds, primaryHeight: primaryHeight),
      styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    window.level = .normal
    window.backgroundColor = .white
    window.contentView!.setAccessibilityElement(false)
    for (index, title) in ["Synthetic save", "Synthetic share"].enumerated() {
      let button = NSButton(title: title, target: nil, action: nil)
      button.frame = CGRect(x: 20, y: 20 + index * 40, width: 140, height: 32)
      window.contentView!.addSubview(button)
    }
    let secret = NSSecureTextField(frame: CGRect(x: 20, y: 110, width: 140, height: 24))
    secret.stringValue = "synthetic-secret"
    secret.placeholderString = "Synthetic passphrase"
    window.contentView!.addSubview(secret)
    let block = NSBox(frame: CGRect(x: 240, y: 100, width: 80, height: 60))
    block.boxType = .custom
    block.borderWidth = 0
    block.fillColor = NSColor(srgbRed: 0, green: 1, blue: 0, alpha: 1)
    window.contentView!.addSubview(block)

    overlay = OverlayPanel(
      display: CGDisplayBounds(CGMainDisplayID()), primaryHeight: primaryHeight)
    let ink = NSBox(
      frame: appKitFrame(bounds, primaryHeight: primaryHeight).insetBy(dx: 5, dy: 5))
    ink.boxType = .custom
    ink.borderWidth = 0
    ink.fillColor = NSColor(srgbRed: 1, green: 0, blue: 1, alpha: 1)
    overlay.contentView!.addSubview(ink)
  }
  var block: CGRect { CGRect(x: bounds.minX + 240, y: bounds.maxY - 160, width: 80, height: 60) }
}

/// Uses AppKit's mouse-down hit testing without posting an event. Windows that
/// ignore mouse events never appear.
func hits(_ point: CGPoint, primaryHeight: CGFloat) -> [Int] {
  let location = NSPoint(x: point.x, y: primaryHeight - point.y)
  var found: [Int] = []
  var next = NSWindow.windowNumber(at: location, belowWindowWithWindowNumber: 0)
  while next > 0, !found.contains(next), found.count < 200 {
    found.append(next)
    next = NSWindow.windowNumber(at: location, belowWindowWithWindowNumber: next)
  }
  return found
}

func windowChecks() {
  let front = NSWorkspace.shared.frontmostApplication?.processIdentifier
  let fixture = Fixture()
  fixture.window.orderFrontRegardless()
  fixture.overlay.orderFrontRegardless()
  let panel = fixture.overlay
  expect(panel.styleMask.contains(.nonactivatingPanel), "panel is non-activating")
  expect(panel.ignoresMouseEvents, "panel ignores mouse events")
  expect(panel.level == .floating, "panel floats")
  panel.makeKey()
  expect(!panel.isKeyWindow && !panel.canBecomeMain, "panel refuses key and main status")

  DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
    expect(
      window(UInt32(panel.windowNumber))?.bounds.cg == CGDisplayBounds(CGMainDisplayID()),
      "window server places the panel over the whole display")
    expect(
      NSWorkspace.shared.frontmostApplication?.processIdentifier == front,
      "frontmost app is unchanged")
    let centre = CGPoint(x: fixture.bounds.midX, y: fixture.bounds.midY)
    let stack = hits(centre, primaryHeight: fixture.primaryHeight)
    expect(stack.contains(fixture.window.windowNumber), "fixture receives the hit test")
    expect(!stack.contains(panel.windowNumber), "hit test passes through opaque ink")
    panel.ignoresMouseEvents = false
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {
      expect(
        hits(centre, primaryHeight: fixture.primaryHeight).contains(panel.windowNumber),
        "control: the same panel is hit once it accepts the mouse")
      panel.ignoresMouseEvents = true

      exit(failures == 0 ? 0 : 1)
    }
  }
}

func pixels() {
  guard let image = NSBitmapImageRep(data: FileHandle.standardInput.readDataToEndOfFile()),
    let data = image.bitmapData
  else { exit(1) }
  var left = Int.max
  var top = Int.max
  var right = -1
  var bottom = -1
  var ink = 0
  for y in 0..<image.pixelsHigh {
    for x in 0..<image.pixelsWide {
      let pixel = data + y * image.bytesPerRow + x * image.samplesPerPixel
      // Wide tolerances absorb display colour profiles.
      if pixel[0] < 130, pixel[1] > 200, pixel[2] < 130 {
        left = min(left, x)
        top = min(top, y)
        right = max(right, x + 1)
        bottom = max(bottom, y + 1)
      } else if pixel[0] > 200, pixel[1] < 130, pixel[2] > 200 {
        ink += 1
      }
    }
  }
  print(json: [
    "block": [left, top, right, bottom], "ink": ink, "width": image.pixelsWide,
    "height": image.pixelsHigh,
  ])
}

@main
struct Check {
  static func main() {
    let arguments = CommandLine.arguments.dropFirst()
    switch arguments.first {
    case "logic":
      logic()
      tree()
      exit(failures == 0 ? 0 : 1)
    case "pixels": pixels()
    case "hits":
      guard arguments.count == 3, let x = Double(arguments[2]), let y = Double(arguments[3])
      else { exit(2) }
      _ = NSApplication.shared
      print(json: [
        "hits": hits(
          CGPoint(x: x, y: y), primaryHeight: CGDisplayBounds(CGMainDisplayID()).height)
      ])
    case "describe":
      guard arguments.count == 2, let id = UInt32(arguments[2]), let found = window(id)
      else { exit(2) }
      print(json: [
        "layer": found.layer, "pid": Int(found.pid),
        "bounds": [found.bounds.x, found.bounds.y, found.bounds.width, found.bounds.height],
        "frontmost": Int(NSWorkspace.shared.frontmostApplication?.processIdentifier ?? 0),
      ])
    case "windows", "fixture":
      let app = NSApplication.shared
      app.setActivationPolicy(.accessory)
      if arguments.first == "windows" {
        DispatchQueue.main.async(execute: windowChecks)
      } else {
        let fixture = Fixture()
        fixture.window.orderFrontRegardless()
        fixture.overlay.orderFrontRegardless()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
          print(json: [
            "pid": Int(getpid()), "window": fixture.window.windowNumber,
            "overlay": fixture.overlay.windowNumber,
            "bounds": [120, 120, 420, 260],
            "block": [
              fixture.block.minX, fixture.block.minY, fixture.block.width, fixture.block.height,
            ],
          ])
        }
        Thread.detachNewThread {
          _ = FileHandle.standardInput.readDataToEndOfFile()
          exit(0)
        }
      }
      app.run()
    default: exit(2)
    }
  }
}
