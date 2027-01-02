import Cocoa
import WebKit

// The fixture is installed in <isolated home>/Applications even when Finder launches it.
let home = Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent()
guard home.lastPathComponent.hasPrefix("orbit-"),
  FileManager.default.fileExists(atPath: home.appendingPathComponent("error.log").path)
else { exit(2) }
let resources = Bundle.main.resourceURL!
let app = NSApplication.shared
final class Host: NSObject, NSApplicationDelegate, WKNavigationDelegate {
  let window = NSWindow(
    contentRect: NSRect(x: 0, y: 0, width: 960, height: 680),
    styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
  let web: WKWebView = {
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = .nonPersistent()
    return WKWebView(
      frame: CGRect(x: 0, y: 0, width: 960, height: 680), configuration: configuration)
  }()
  let worker = Process()
  let stream = Pipe()
  func applicationOpenUntitledFile(_ sender: NSApplication) -> Bool {
    launch(home.appendingPathComponent("Sample Notes"))
    return true
  }
  func application(_ sender: NSApplication, open urls: [URL]) {
    let target = urls.first.map { URL(fileURLWithPath: $0.path).resolvingSymlinksInPath() }
    guard urls.count == 1, urls[0].isFileURL, let target,
      target.path.hasPrefix(home.resolvingSymlinksInPath().path + "/")
    else {
      try? "Rejected target: \(String(describing: target)) under \(home.path)".write(
        to: home.appendingPathComponent("error.log"), atomically: true, encoding: .utf8)
      sender.terminate(nil)
      return
    }
    launch(target)
  }
  func launch(_ target: URL) {
    guard !worker.isRunning else { return }
    window.title = "Orbit"
    window.contentView = web
    web.navigationDelegate = self
    window.center()
    window.makeKeyAndOrderFront(nil)
    worker.environment = ["HOME": home.path, "TMPDIR": home.path,
      "PATH": "/usr/bin:/bin:/usr/sbin:/sbin", "LANG": "en_US.UTF-8"]
    worker.currentDirectoryURL = resources
    worker.executableURL = resources.appendingPathComponent("release/runtime/node")
    worker.arguments = [
      "release/runtime/packages/cli/index.mjs", "distribution", "run", "./release", "--desktop",
      "--public-key", "publisher.pem", "-w", target.path,
    ]
    worker.standardOutput = stream
    worker.standardError = FileHandle(
      forWritingAtPath: home.appendingPathComponent("error.log").path)!
    try! worker.run()
    try! "\(ProcessInfo.processInfo.processIdentifier) \(worker.processIdentifier)".write(
      to: home.appendingPathComponent("pids"), atomically: true, encoding: .utf8)
    DispatchQueue.global().async {
      var buffer = Data()
      while true {
        let bytes = self.stream.fileHandleForReading.availableData
        if bytes.isEmpty { break }
        buffer.append(bytes)
        guard let lines = String(data: buffer, encoding: .utf8), lines.hasSuffix("\n"),
          let line = lines.split(separator: "\n").first(where: { $0.hasPrefix("ORBIT ") }),
          let url = URL(string: String(line.dropFirst(6))), url.host == "127.0.0.1",
          url.scheme == "http"
        else { continue }
        DispatchQueue.main.async { self.web.load(URLRequest(url: url)) }
        break
      }
    }
    Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { _ in
      if !self.worker.isRunning
        || FileManager.default.fileExists(atPath: home.appendingPathComponent("stop").path)
      {
        app.terminate(nil)
      }
    }
  }
  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    if window.isVisible {
      try! "visible".write(
        to: home.appendingPathComponent("visible"), atomically: true, encoding: .utf8)
    }
  }
  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
  func applicationWillTerminate(_ notification: Notification) {
    if worker.isRunning {
      worker.terminate()
      worker.waitUntilExit()
    }
    try? "done".write(to: home.appendingPathComponent("closed"), atomically: true, encoding: .utf8)
  }
}
let host = Host()
app.delegate = host
app.setActivationPolicy(.regular)
app.run()
