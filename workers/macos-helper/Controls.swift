import ApplicationServices
import Foundation

struct Control: Encodable {
  let role: String
  let label: String
  let enabled: Bool
  let bounds: Rect
}

struct Controls: Encodable {
  let windowId: UInt32
  let pid: Int32
  let bounds: Rect
  let controls: [Control]
  /// True when the time or node budget ended the walk early.
  let truncated: Bool
}

/// Reads names, roles and geometry. Values are never requested, so typed text
/// and passwords stay in the target app.
final class ControlReader {
  static let roles: Set<String> = [
    "AXButton", "AXCheckBox", "AXColorWell", "AXComboBox", "AXDisclosureTriangle",
    "AXIncrementor", "AXLink", "AXMenuButton", "AXPopUpButton", "AXRadioButton",
    "AXSlider", "AXTextArea", "AXTextField",
  ]
  static let maxNodes = 2_000
  static let maxControls = 500

  typealias Copy = (AXUIElement, [String]) -> (AXError, [AnyObject])
  typealias SetTimeout = (AXUIElement, Float) -> AXError

  private let perCall: TimeInterval
  private let deadline: TimeInterval
  private let now: () -> TimeInterval
  private let setTimeout: SetTimeout
  private let copy: Copy

  init(
    budget: TimeInterval = 0.4, perCall: TimeInterval = 0.15,
    now: @escaping () -> TimeInterval = { ProcessInfo.processInfo.systemUptime },
    setTimeout: @escaping SetTimeout = AXUIElementSetMessagingTimeout,
    copy: @escaping Copy = ControlReader.copyAttributes
  ) {
    self.perCall = perCall
    self.now = now
    self.setTimeout = setTimeout
    self.copy = copy
    deadline = now() + budget
  }

  static func copyAttributes(_ element: AXUIElement, _ names: [String]) -> (AXError, [AnyObject]) {
    var values: CFArray?
    let error = AXUIElementCopyMultipleAttributeValues(
      element, names as CFArray, AXCopyMultipleAttributeOptions(), &values)
    return (error, values as [AnyObject]? ?? [])
  }

  private var expired: Bool { deadline - now() < 0.01 }

  /// One message, with its timeout set on this exact element immediately before
  /// sending. An equal element elsewhere does not inherit the value.
  private func read(_ element: AXUIElement, _ names: [String]) throws -> [String: AnyObject] {
    let remaining = deadline - now()
    guard remaining > 0 else { throw Failure("target-unresponsive") }
    var error = setTimeout(element, Float(min(perCall, remaining)))
    var values: [AnyObject] = []
    if error == .success { (error, values) = copy(element, names) }
    switch error {
    case .success: break
    case .apiDisabled: throw Failure("accessibility-denied")
    case .cannotComplete: throw Failure("target-unresponsive")
    default: throw Failure("element-gone")
    }
    guard values.count == names.count else { throw Failure("element-gone") }
    return Dictionary(uniqueKeysWithValues: zip(names, values))
  }

  private func frame(_ values: [String: AnyObject]) -> CGRect? {
    guard let position = values["AXPosition"], CFGetTypeID(position) == AXValueGetTypeID(),
      let extent = values["AXSize"], CFGetTypeID(extent) == AXValueGetTypeID()
    else { return nil }
    var origin = CGPoint.zero
    var size = CGSize.zero
    // A missing attribute arrives as an AXError value and fails this conversion.
    guard AXValueGetValue(position as! AXValue, .cgPoint, &origin),
      AXValueGetValue(extent as! AXValue, .cgSize, &size)
    else { return nil }
    let rect = CGRect(origin: origin, size: size)
    return Rect(rect).isValid ? rect : nil
  }

  /// Match the capture window to one accessibility window by frame. Refuse when
  /// several share it rather than reading controls from the wrong window.
  private func root(pid: pid_t, bounds: CGRect) throws -> AXUIElement {
    let app = AXUIElementCreateApplication(pid)
    let found: [String: AnyObject]
    do { found = try read(app, ["AXWindows"]) } catch let failure as Failure {
      throw failure.code == "element-gone" ? Failure("target-gone") : failure
    }
    var matches: [AXUIElement] = []
    for element in found["AXWindows"] as? [AXUIElement] ?? [] {
      do {
        guard let box = frame(try read(element, ["AXPosition", "AXSize"])) else { continue }
        if abs(box.minX - bounds.minX) <= 1, abs(box.minY - bounds.minY) <= 1,
          abs(box.width - bounds.width) <= 1, abs(box.height - bounds.height) <= 1
        {
          matches.append(element)
        }
      } catch let failure as Failure where failure.code == "element-gone" { continue }
    }
    guard let match = matches.first else { throw Failure("target-gone") }
    guard matches.count == 1 else { throw Failure("ambiguous-window") }
    return match
  }

  func read(windowId: UInt32, pid: pid_t, bounds: CGRect) throws -> Controls {
    var queue = [try root(pid: pid, bounds: bounds)]
    var controls: [Control] = []
    var index = 0
    var truncated = false
    let names = [
      "AXRole", "AXTitle", "AXDescription", "AXPlaceholderValue", "AXEnabled", "AXPosition",
      "AXSize", "AXChildren",
    ]
    while index < queue.count {
      if expired || controls.count == Self.maxControls {
        truncated = true
        break
      }
      let values: [String: AnyObject]
      do { values = try read(queue[index], names) } catch let failure as Failure
        where failure.code == "element-gone"
      {
        index += 1
        continue
      } catch let failure as Failure where failure.code == "target-unresponsive" && expired {
        // The budget clipped this call. Keep what the target already answered.
        truncated = true
        break
      }
      index += 1
      let children = values["AXChildren"] as? [AXUIElement] ?? []
      let space = Self.maxNodes - queue.count
      if children.count > space { truncated = true }
      queue.append(contentsOf: children.prefix(max(0, space)))

      guard let role = values["AXRole"] as? String, Self.roles.contains(role),
        let box = frame(values)?.intersection(bounds), Rect(box).isValid
      else { continue }
      let label =
        ["AXTitle", "AXDescription", "AXPlaceholderValue"]
        .compactMap { (values[$0] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) }
        .first { !$0.isEmpty } ?? ""
      controls.append(
        Control(
          role: role, label: String(label.prefix(256)),
          enabled: values["AXEnabled"] as? Bool ?? true, bounds: Rect(box)))
    }
    return Controls(
      windowId: windowId, pid: pid, bounds: Rect(bounds), controls: controls, truncated: truncated)
  }
}
