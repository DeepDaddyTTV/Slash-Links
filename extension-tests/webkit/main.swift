// Loads the extension into WebKit, the engine Safari uses, and opens URLs through a local proxy.
// Usage: webkit-check <extension folder> <proxy port> <config file> <url>...
// The config file holds what the app would answer, and is read again for each request.
// A url of "wait:<file>" copies that file over the config and gives the extension time to notice.
// Prints one JSON object: {"errors":[...],"results":[{"url":"...","final":"..."}]}
import AppKit
import Network
import WebKit

final class Tab: NSObject, WKWebExtensionTab {
    let view: WKWebView
    weak var window: Window?
    init(view: WKWebView) { self.view = view }
    func webView(for context: WKWebExtensionContext) -> WKWebView? { view }
    func window(for context: WKWebExtensionContext) -> (any WKWebExtensionWindow)? { window }
    func url(for context: WKWebExtensionContext) -> URL? { view.url }
}

final class Window: NSObject, WKWebExtensionWindow {
    let tab: Tab
    init(tab: Tab) { self.tab = tab }
    func tabs(for context: WKWebExtensionContext) -> [any WKWebExtensionTab] { [tab] }
    func activeTab(for context: WKWebExtensionContext) -> (any WKWebExtensionTab)? { tab }
}

@MainActor
final class Check: NSObject, WKNavigationDelegate, WKWebExtensionControllerDelegate {
    let controller = WKWebExtensionController(configuration: .nonPersistent())
    var windows: [Window] = []
    var config: URL!

    func webExtensionController(_ controller: WKWebExtensionController, openWindowsFor context: WKWebExtensionContext) -> [any WKWebExtensionWindow] { windows }

    // Stands in for the app.
    func webExtensionController(_ controller: WKWebExtensionController, sendMessage message: Any, toApplicationWithIdentifier identifier: String?, for context: WKWebExtensionContext, replyHandler: @escaping (Any?, (any Error)?) -> Void) {
        let answer = (try? Data(contentsOf: config)).flatMap { try? JSONSerialization.jsonObject(with: $0) }
        replyHandler(["config": answer ?? NSNull()], nil)
    }

    // The local proxy uses a throwaway certificate.
    func webView(_ webView: WKWebView, respondTo challenge: URLAuthenticationChallenge) async -> (URLSession.AuthChallengeDisposition, URLCredential?) {
        guard let trust = challenge.protectionSpace.serverTrust else { return (.performDefaultHandling, nil) }
        return (.useCredential, URLCredential(trust: trust))
    }

    func open(_ address: String, port: UInt16) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        let store = WKWebsiteDataStore.nonPersistent()
        store.proxyConfigurations = [ProxyConfiguration(httpCONNECTProxy: .hostPort(host: "127.0.0.1", port: .init(rawValue: port)!))]
        configuration.websiteDataStore = store
        configuration.webExtensionController = controller
        let view = WKWebView(frame: NSRect(x: 0, y: 0, width: 390, height: 844), configuration: configuration)
        view.navigationDelegate = self
        let tab = Tab(view: view)
        let window = Window(tab: tab)
        tab.window = window
        windows.append(window)
        controller.didOpenWindow(window)
        controller.didOpenTab(tab)
        view.load(URLRequest(url: URL(string: address)!))
        return view
    }

    func run(folder: URL, port: UInt16, config: URL, urls: [String]) async throws {
        self.config = config
        let webExtension = try await WKWebExtension(resourceBaseURL: folder)
        let context = WKWebExtensionContext(for: webExtension)
        for permission in webExtension.requestedPermissions { context.setPermissionStatus(.grantedExplicitly, for: permission) }
        for pattern in webExtension.allRequestedMatchPatterns { context.setPermissionStatus(.grantedExplicitly, for: pattern) }
        context.hasAccessToPrivateData = true // the test pages use a temporary data store
        controller.delegate = self
        try controller.load(context)
        try await Task.sleep(for: .seconds(2))

        var opened: [(String, WKWebView)] = []
        for url in urls {
            if url.hasPrefix("wait:") {
                try Data(contentsOf: URL(fileURLWithPath: String(url.dropFirst(5)))).write(to: config)
                try await Task.sleep(for: .seconds(62))
            } else {
                opened.append((url, open(url, port: port)))
            }
        }
        try await Task.sleep(for: .seconds(4))
        let results = opened.map { ["url": $0.0, "final": $0.1.url?.absoluteString ?? ""] }
        let errors = (webExtension.errors + context.errors).map { $0.localizedDescription }
        let data = try JSONSerialization.data(withJSONObject: ["errors": errors, "results": results])
        print(String(decoding: data, as: UTF8.self))
    }
}

@main
struct Main {
    @MainActor static func main() {
        let arguments = CommandLine.arguments
        let check = Check()
        NSApplication.shared.setActivationPolicy(.prohibited)
        Task {
            do {
                try await check.run(folder: URL(fileURLWithPath: arguments[1]), port: UInt16(arguments[2])!, config: URL(fileURLWithPath: arguments[3]), urls: Array(arguments.dropFirst(4)))
                exit(0)
            } catch {
                FileHandle.standardError.write(Data("\(error)\n".utf8))
                exit(1)
            }
        }
        withExtendedLifetime(check) { NSApplication.shared.run() }
    }
}
