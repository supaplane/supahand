import AppKit

/// Native presentation surface for one display. Electron's panel window uses the
/// same settings; see packages/macos-bridge/overlay.ts.
final class OverlayPanel: NSPanel {
  init(display bounds: CGRect, primaryHeight: CGFloat) {
    super.init(
      contentRect: appKitFrame(bounds, primaryHeight: primaryHeight),
      styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    level = .floating
    isFloatingPanel = true
    hidesOnDeactivate = false
    ignoresMouseEvents = true
    isOpaque = false
    backgroundColor = .clear
    hasShadow = false
    isReleasedWhenClosed = false
    animationBehavior = .none
    collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
  }

  override var canBecomeKey: Bool { false }
  override var canBecomeMain: Bool { false }
  // Keep the menu bar from shifting the panel and every mark with it.
  override func constrainFrameRect(_ frame: NSRect, to screen: NSScreen?) -> NSRect { frame }
}
