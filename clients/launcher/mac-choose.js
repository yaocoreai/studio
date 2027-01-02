ObjC.import('Cocoa')
function run(argv) {
  const [title, icon] = argv
  const app = $.NSApplication.sharedApplication
  app.setActivationPolicy(0)
  app.applicationIconImage = $.NSImage.alloc.initWithContentsOfFile(icon)
  app.activateIgnoringOtherApps(true)
  const panel = $.NSOpenPanel.openPanel
  panel.title = 'Studio'
  panel.message = title
  panel.prompt = title
  panel.canChooseFiles = false
  panel.canChooseDirectories = true
  panel.allowsMultipleSelection = false
  panel.canCreateDirectories = true
  panel.directoryURL = $.NSURL.fileURLWithPath(
    $.NSProcessInfo.processInfo.environment.objectForKey('HOME'),
  )
  const result = panel.runModal
  // JXA can bridge NSInteger responses as decimal strings.
  return String(result) === String($.NSModalResponseOK) ? ObjC.unwrap(panel.URL.path) : ''
}
