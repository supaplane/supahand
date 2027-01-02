#import <AVFoundation/AVFoundation.h>
#import <ApplicationServices/ApplicationServices.h>

// Preflight only. A missing grant never opens a system dialogue.
bool accessibility_allowed(void) { return AXIsProcessTrusted(); }
bool capture_allowed(void) { return CGPreflightScreenCaptureAccess(); }
bool input_allowed(void) { return CGPreflightPostEventAccess(); }

bool microphone_allowed(void) {
    @autoreleasepool {
        return [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio]
            == AVAuthorizationStatusAuthorized;
    }
}

// Return presence only. No element, name or text crosses the pipe.
bool focus_available(void) {
    if (!AXIsProcessTrusted()) return false;
    AXUIElementRef system = AXUIElementCreateSystemWide();
    if (!system) return false;
    CFTypeRef element = NULL;
    AXError error = AXUIElementSetMessagingTimeout(system, 0.1f);
    if (error == kAXErrorSuccess) {
        error = AXUIElementCopyAttributeValue(system, kAXFocusedUIElementAttribute, &element);
    }
    bool found = error == kAXErrorSuccess && element != NULL;
    if (element) CFRelease(element);
    CFRelease(system);
    return found;
}
