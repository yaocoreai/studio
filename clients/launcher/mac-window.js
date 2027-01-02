// Executed by macOS JavaScript for Automation, never by the web page.
// No script-message handler, filesystem access or Node bridge is exposed to web content.
ObjC.import('Cocoa')
ObjC.import('WebKit')

function run(args) {
  const [
    url,
    icon,
    copyLabel,
    browserLabel,
    saveLabel,
    closeLabel,
    quit,
    edit,
    undo,
    redo,
    cut,
    copy,
    paste,
    selectAll,
  ] = args
  if (!/^http:\/\/127\.0\.0\.1:\d+\/\?studioApp=window#launch=[a-f0-9-]{36}$/.test(url))
    throw Error('Invalid Studio URL')
  const app = $.NSApplication.sharedApplication
  app.setActivationPolicy(0)
  app.applicationIconImage = $.NSImage.alloc.initWithContentsOfFile(icon)
  const frame = $.NSScreen.mainScreen.visibleFrame
  const bounds = $.NSMakeRect(
    0,
    0,
    Math.min(1280, frame.size.width),
    Math.min(850, frame.size.height),
  )
  const win = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer(bounds, 15, 2, false)
  win.releasedWhenClosed = false
  const config = $.WKWebViewConfiguration.alloc.init
  config.websiteDataStore = $.WKWebsiteDataStore.nonPersistentDataStore
  const view = $.WKWebView.alloc.initWithFrameConfiguration(bounds, config)
  win.contentView = view
  win.title = 'Studio'
  win.center

  function address() {
    const match = /^http:\/\/127\.0\.0\.1:\d+\//.exec(ObjC.unwrap(view.URL.absoluteString))
    return match && match[0]
  }
  function canClose() {
    if (!String(ObjC.unwrap(view.title)).startsWith('● ')) return true
    const alert = $.NSAlert.alloc.init
    alert.messageText = saveLabel
    alert.runModal
    return false
  }
  ObjC.registerSubclass({
    name: 'StudioWindowDelegate',
    methods: {
      'windowShouldClose:': { types: ['bool', ['id']], implementation: canClose },
      'windowWillClose:': {
        types: ['void', ['id']],
        implementation: function () {
          app.stop(null)
        },
      },
      'applicationShouldTerminate:': {
        types: ['NSUInteger', ['id']],
        implementation: function () {
          return canClose() ? 1 : 0
        },
      },
      'copyStudioURL:': {
        types: ['void', ['id']],
        implementation: function () {
          const link = address()
          if (!link) return
          const board = $.NSPasteboard.generalPasteboard
          board.clearContents
          board.setStringForType(link, $.NSPasteboardTypeString)
        },
      },
      'openStudioURL:': {
        types: ['void', ['id']],
        implementation: function () {
          const link = address()
          if (link) $.NSWorkspace.sharedWorkspace.openURL($.NSURL.URLWithString(link))
        },
      },
    },
  })
  const delegate = $.StudioWindowDelegate.alloc.init
  win.delegate = delegate
  app.delegate = delegate
  const bar = $.NSMenu.alloc.init
  function menu(title, entries) {
    const item = $.NSMenuItem.alloc.init
    const menu = $.NSMenu.alloc.initWithTitle(title)
    for (const [label, action, key, target] of entries) {
      const row = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(label, action, key)
      if (target) row.target = target
      menu.addItem(row)
    }
    item.submenu = menu
    bar.addItem(item)
  }
  menu('Studio', [
    [copyLabel, 'copyStudioURL:', '', delegate],
    [browserLabel, 'openStudioURL:', '', delegate],
    [closeLabel, 'performClose:', 'w'],
    [quit, 'terminate:', 'q'],
  ])
  menu(edit, [
    [undo, 'undo:', 'z'],
    [redo, 'redo:', 'Z'],
    [cut, 'cut:', 'x'],
    [copy, 'copy:', 'c'],
    [paste, 'paste:', 'v'],
    [selectAll, 'selectAll:', 'a'],
  ])
  app.mainMenu = bar
  win.makeKeyAndOrderFront(null)
  app.activateIgnoringOtherApps(true)
  view.loadRequest($.NSURLRequest.requestWithURL($.NSURL.URLWithString(url)))
  app.run
}
