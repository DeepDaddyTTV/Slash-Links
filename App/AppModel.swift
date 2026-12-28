import SafariServices
import SwiftUI

@MainActor @Observable
final class AppModel {
    enum Screen { case connect, safari, main }
    enum Page: String, CaseIterable { case links = "Links", settings = "Settings" }
    enum ListState: Equatable { case loading, ready, needsSignIn, failed }

    static let extensionID = "io.github.deepdaddyttv.slashlinks.extension"

    let store: Store
    let server: Server
    private(set) var connection: Connection?
    private(set) var links: [Link]
    private(set) var engines: Set<SearchEngine>
    private(set) var listState = ListState.loading
    private(set) var problem: ServerProblem?
    private(set) var isConnecting = false
    private(set) var extensionIsOn: Bool?
    var appearance: Appearance { didSet { store.appearance = appearance } }
    var screen: Screen
    var page = Page.links
    var typedAddress = ""
    var search = ""
    var selectedAlias: String?

    init(store: Store = Store(), server: Server = Server()) {
        self.store = store
        self.server = server
        connection = store.connection
        links = store.links
        engines = store.engines
        appearance = store.appearance
        screen = store.connection == nil ? .connect : store.finishedSetup ? .main : .safari
        if store.connection?.isSample == false { typedAddress = store.connection?.shownAddress ?? "" }
    }

    var matches: [Link] {
        let query = search.trimmingCharacters(in: .whitespaces).lowercased()
        guard !query.isEmpty, let word = connection?.word else { return links }
        return links.filter { $0.name.lowercased().contains(query) || "\(word)/\($0.alias)".contains(query) || $0.target.lowercased().contains(query) }
    }
    var selected: Link? { matches.first { $0.alias == selectedAlias } ?? matches.first }

    func connect() async {
        guard !isConnecting else { return }
        isConnecting = true
        problem = nil
        defer { isConnecting = false }
        do {
            save(try await server.connect(to: typedAddress), links: [])
            await refresh()
            screen = store.finishedSetup ? .main : .safari
        } catch {
            problem = error as? ServerProblem ?? .noAnswer
        }
    }

    func useSamples() {
        problem = nil
        save(.sample, links: Connection.sampleLinks)
        listState = .ready
        screen = .safari
    }

    func changeServer() {
        problem = nil
        screen = .connect
    }

    func cancelChange() {
        problem = nil
        if connection?.isSample == false { typedAddress = connection?.shownAddress ?? "" }
        screen = .main
    }

    func finishSetup() {
        store.finishedSetup = true
        page = .links
        screen = .main
    }

    func setWord(_ word: String) -> Bool {
        let clean = word.trimmingCharacters(in: CharacterSet(charactersIn: " /")).lowercased()
        guard Connection.isValidWord(clean), var next = connection else { return false }
        next.word = clean
        save(next, links: links)
        return true
    }

    func set(_ engine: SearchEngine, on: Bool) {
        if on { engines.insert(engine) } else { engines.remove(engine) }
        store.engines = engines
    }

    /// Reads the links again, and the short word in case it was changed on the server.
    func refresh() async {
        await checkExtension()
        guard let current = connection, !current.isSample else { listState = .ready; return }
        if links.isEmpty { listState = .loading }
        do {
            if var fresh = try? await server.connect(to: current.origin.absoluteString) {
                if !fresh.wordIsFromServer { fresh.word = current.word }
                guard connection == current else { return }
                save(fresh, links: links)
            }
            let answer = try await server.links(at: current.origin)
            guard connection?.origin.host() == current.origin.host() else { return }
            switch answer {
            case .list(let list): links = list; listState = .ready
            case .needsSignIn: links = []; listState = .needsSignIn
            }
            store.links = links
        } catch {
            guard connection?.origin.host() == current.origin.host() else { return }
            listState = .failed
        }
    }

    func checkExtension() async {
        guard #available(iOS 26.2, *) else { return }
        extensionIsOn = (try? await SFSafariExtensionManager.stateOfExtension(withIdentifier: Self.extensionID))?.isEnabled
    }

    func openExtensionSettings() {
        if #available(iOS 26.2, *) {
            SFSafariSettings.openExtensionsSettings(forIdentifiers: [Self.extensionID]) { error in
                if error != nil { Self.openAppSettings() }
            }
        } else {
            Self.openAppSettings()
        }
    }

    static func openAppSettings() {
        if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
    }

    private func save(_ next: Connection, links: [Link]) {
        connection = next
        self.links = links
        store.connection = next
        store.links = links
    }
}
