import Cocoa

// The caller creates a dedicated Finder window containing only this test app.
let path = CommandLine.arguments[1]
let item = URL(fileURLWithPath: path)
let workspace = NSWorkspace.shared
if path == "handler" {
  let url = URL(string: "studio://file/")!
  print(workspace.urlForApplication(toOpen: url)?.path ?? "")
  exit(0)
}
func stop(_ reason: String) -> Never {
  FileHandle.standardError.write(Data((reason + "\n").utf8))
  exit(1)
}
if CommandLine.arguments.count == 4 && CommandLine.arguments[2] == "open" {
  let document = URL(fileURLWithPath:CommandLine.arguments[3])
  let config = NSWorkspace.OpenConfiguration()
  config.activates = false
  config.addsToRecentItems = false
  config.promptsUserIfNeeded = false
  config.createsNewApplicationInstance = true
  workspace.open([document],withApplicationAt:item,configuration:config) { launched, error in
    if let error { stop(error.localizedDescription) }
    guard launched?.bundleURL?.path == path else { stop("Unexpected application") }
    exit(0)
  }
  RunLoop.main.run(until:Date(timeIntervalSinceNow:30))
  stop("Open With timed out")
}
guard AXIsProcessTrusted(), let finder = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.finder").first else {
  stop("Finder and Accessibility are required")
}
let root = AXUIElementCreateApplication(finder.processIdentifier)
func attr(_ element: AXUIElement, _ key: String) -> CFTypeRef? {
  var value: CFTypeRef?
  AXUIElementCopyAttributeValue(element, key as CFString, &value)
  return value
}
func point(_ element: AXUIElement) -> CGPoint? {
  guard let p = attr(element, "AXPosition"), let s = attr(element, "AXSize"),
    CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID() else { return nil }
  var pos = CGPoint.zero, size = CGSize.zero
  guard AXValueGetValue(p as! AXValue, .cgPoint, &pos),
    AXValueGetValue(s as! AXValue, .cgSize, &size) else { return nil }
  return CGPoint(x: pos.x + size.width/2, y: pos.y + size.height/2)
}
let folder = item.deletingLastPathComponent()
let name = item.deletingPathExtension().lastPathComponent
func matches(_ node: AXUIElement) -> Bool {
  if let url = attr(node,"AXURL") as? URL { return url.path == path }
  return ["AXTitle","AXValue","AXDescription"].contains { key in
    guard let text = attr(node,key) as? String else { return false }
    return text == name || text == item.lastPathComponent
  }
}
for _ in 0..<50 {
  usleep(150000)
  guard let window = attr(root, "AXFocusedWindow"),
    CFGetTypeID(window) == AXUIElementGetTypeID() else { continue }
  let win = window as! AXUIElement
  guard attr(win,"AXTitle") as? String == folder.lastPathComponent else { continue }
  var nodes = [win]
  while let node = nodes.popLast() {
    if matches(node), let location = point(node) {
      var hit: AXUIElement?
      AXUIElementCopyElementAtPosition(root, Float(location.x), Float(location.y), &hit)
      guard let hit, matches(hit), workspace.frontmostApplication?.processIdentifier == finder.processIdentifier else { continue }
      let windowID = Int64(CommandLine.arguments[2])!
      let owner = (CGWindowListCopyWindowInfo(.optionIncludingWindow,CGWindowID(windowID)) as? [[String:Any]])?.first?["kCGWindowOwnerPID"] as? Int32
      guard owner == finder.processIdentifier else { stop("Unexpected window owner") }
      let system = AXUIElementCreateSystemWide()
      for count in 1...2 {
        var current: AXUIElement?
        AXUIElementCopyElementAtPosition(system,Float(location.x),Float(location.y),&current)
        guard let current, CFEqual(current,hit), matches(current),
          workspace.frontmostApplication?.processIdentifier == finder.processIdentifier,
          let focused = attr(root,"AXFocusedWindow"), CFEqual(focused,win)
        else { stop("Test icon no longer focused") }
        for kind in [CGEventType.leftMouseDown, .leftMouseUp] {
          guard let event = CGEvent(mouseEventSource:nil,mouseType:kind,mouseCursorPosition:location,mouseButton:.left) else { stop("Cannot create mouse event") }
          event.setIntegerValueField(.mouseEventClickState,value:Int64(count))
          event.post(tap:.cghidEventTap)
          usleep(25000)
        }
      }
      usleep(1000000)
      exit(0)
    }
    nodes += attr(node,"AXChildren") as? [AXUIElement] ?? []
  }
}
stop("No matching Finder item in focused test window")
