// Native setup runs before a workspace (and therefore any plugin) is loaded.
ObjC.import('Cocoa')
function run(argv) {
  const [kind, title, detail, icon] = argv
  const app = $.NSApplication.sharedApplication
  app.setActivationPolicy(0)
  app.applicationIconImage = $.NSImage.alloc.initWithContentsOfFile(icon)
  let backdrop
  if (kind === 'initial') {
    backdrop = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer(
      $.NSScreen.mainScreen.frame,
      0,
      2,
      false,
    )
    backdrop.backgroundColor = $.NSColor.windowBackgroundColor
    backdrop.releasedWhenClosed = false
    backdrop.orderFrontRegardless
  }
  app.activateIgnoringOtherApps(true)
  const panel = $.NSOpenPanel.openPanel
  panel.title = 'Studio'
  panel.message = kind === 'initial' ? detail : title
  panel.prompt = title
  panel.canChooseFiles = false
  panel.canChooseDirectories = true
  panel.allowsMultipleSelection = false
  panel.canCreateDirectories = true
  panel.directoryURL = $.NSURL.fileURLWithPath(
    $.NSProcessInfo.processInfo.environment.objectForKey('HOME'),
  )
  const result = panel.runModal
  if (backdrop) backdrop.orderOut(null)
  // JXA can bridge NSInteger responses as decimal strings.
  return String(result) === String($.NSModalResponseOK) ? ObjC.unwrap(panel.URL.path) : ''
}
