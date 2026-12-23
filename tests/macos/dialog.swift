import Cocoa
// Never send keystrokes or click by screen position. Only act on this test bundle's own dialog.
let bundle = URL(fileURLWithPath: CommandLine.arguments[1]).standardizedFileURL
let button = CommandLine.arguments[2]
let marker = CommandLine.arguments[3]
func attr(_ element: AXUIElement, _ key: String) -> AnyObject? {
  var value: CFTypeRef?
  AXUIElementCopyAttributeValue(element, key as CFString, &value)
  return value
}
guard AXIsProcessTrusted() else { fatalError("Accessibility access required") }
for _ in 0..<150 {
  for app in NSWorkspace.shared.runningApplications where app.bundleURL?.standardizedFileURL.path == bundle.path {
    let root = AXUIElementCreateApplication(app.processIdentifier)
    for window in attr(root, "AXWindows") as? [AXUIElement] ?? [] {
      var elements = [window]
      var match = false
      var target: AXUIElement?
      while let node = elements.popLast() {
        if let text = attr(node,"AXValue") as? String, text.contains(marker) { match = true }
        if attr(node,"AXRole") as? String == "AXButton", attr(node,"AXTitle") as? String == button { target = node }
        elements += attr(node, "AXChildren") as? [AXUIElement] ?? []
      }
      if match, let element = target, AXUIElementPerformAction(element, "AXPress" as CFString) == .success { exit(0) }
    }
  }
  usleep(100000)
}
exit(1)
