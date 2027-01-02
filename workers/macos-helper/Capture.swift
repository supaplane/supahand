import AppKit
import ScreenCaptureKit

struct Capture: Encodable {
  let windowId: UInt32
  let displayId: UInt32
  /// Desktop points represented by the image.
  let crop: Rect
  let scale: Double
  /// ScreenCaptureKit returns upright pixels for a rotated display.
  let rotation = 0
  let pixelWidth: Int
  let pixelHeight: Int
  let timestamp: Double
  let png: Data
}

struct CapturePlan: Equatable {
  let crop: CGRect
  /// Display-local points, as used by SCStreamConfiguration.sourceRect.
  let source: CGRect
  let pixelWidth: Int
  let pixelHeight: Int
  let scale: Double

  init(window: CGRect, requested: CGRect?, display: CGRect, scale: Double) throws {
    // Snap to whole pixels so the image and the reported crop agree exactly.
    let visible = (requested ?? window).intersection(window).intersection(display)
    guard !visible.isNull, scale > 0 else { throw Failure("invalid-crop") }
    let left = ((visible.minX - display.minX) * scale).rounded(.up)
    let top = ((visible.minY - display.minY) * scale).rounded(.up)
    let right = ((visible.maxX - display.minX) * scale).rounded(.down)
    let bottom = ((visible.maxY - display.minY) * scale).rounded(.down)
    guard right > left, bottom > top, right - left <= 16_384, bottom - top <= 16_384 else {
      throw Failure("invalid-crop")
    }
    source = CGRect(
      x: left / scale, y: top / scale, width: (right - left) / scale,
      height: (bottom - top) / scale)
    crop = source.offsetBy(dx: display.minX, dy: display.minY)
    pixelWidth = Int(right - left)
    pixelHeight = Int(bottom - top)
    self.scale = scale
  }
}

/// The filter is an allow-list. Ink, including an overlay opened a moment ago,
/// and other apps' windows cannot enter the image. Naming an overlay is an error.
func captureTargets(_ target: UInt32, available: [UInt32], excluding excluded: Set<UInt32>) throws
  -> [UInt32]
{
  guard !excluded.contains(target) else { throw Failure("own-window") }
  let included = available.filter { $0 == target && !excluded.contains($0) }
  guard !included.isEmpty else { throw Failure("target-gone") }
  return included
}

func capture(windowId: UInt32, excluding excluded: Set<UInt32>, crop: CGRect?) async throws
  -> Capture
{
  guard !excluded.contains(windowId) else { throw Failure("own-window") }
  // ScreenCaptureKit can prompt, so never reach it without an existing grant.
  guard CGPreflightScreenCaptureAccess() else { throw Failure("screen-recording-denied") }
  let content = try await SCShareableContent.excludingDesktopWindows(
    true, onScreenWindowsOnly: true)
  let ids = try captureTargets(
    windowId, available: content.windows.map(\.windowID), excluding: excluded)
  let included = content.windows.filter { ids.contains($0.windowID) }
  let bounds = included[0].frame

  func overlap(_ display: SCDisplay) -> CGFloat {
    let area = display.frame.intersection(bounds)
    return area.isNull ? 0 : area.width * area.height
  }
  guard let display = content.displays.max(by: { overlap($0) < overlap($1) }),
    overlap(display) > 0
  else { throw Failure("target-gone") }

  let filter = SCContentFilter(display: display, including: included)
  let plan = try CapturePlan(
    window: bounds, requested: crop, display: display.frame,
    scale: Double(filter.pointPixelScale))
  let configuration = SCStreamConfiguration()
  configuration.sourceRect = plan.source
  configuration.width = plan.pixelWidth
  configuration.height = plan.pixelHeight
  configuration.showsCursor = false
  configuration.captureResolution = .best
  if #available(macOS 14.2, *) { configuration.includeChildWindows = false }

  let image = try await SCScreenshotManager.captureImage(
    contentFilter: filter, configuration: configuration)
  // A move during capture makes the crop wrong. Ask for another observation.
  guard window(windowId)?.bounds.cg == bounds else { throw Failure("target-moved") }
  guard image.width == plan.pixelWidth, image.height == plan.pixelHeight,
    let png = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:])
  else { throw Failure("capture-failed") }
  return Capture(
    windowId: windowId, displayId: display.displayID, crop: Rect(plan.crop), scale: plan.scale,
    pixelWidth: plan.pixelWidth, pixelHeight: plan.pixelHeight,
    timestamp: Date().timeIntervalSince1970 * 1_000, png: png)
}
