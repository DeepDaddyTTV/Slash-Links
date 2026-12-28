import Foundation

enum Appearance: String, Codable { case dark, light }

/// Saved on this device, in the space the app shares with its Safari extension.
struct Store {
    static let group = "group.io.github.deepdaddyttv.slashlinks"
    let defaults: UserDefaults

    init(defaults: UserDefaults? = UserDefaults(suiteName: Store.group)) { self.defaults = defaults ?? .standard }

    var connection: Connection? {
        get { read("connection") }
        nonmutating set { write(newValue, "connection") }
    }
    var links: [Link] {
        get { read("links") ?? [] }
        nonmutating set { write(newValue, "links") }
    }
    var engines: Set<SearchEngine> {
        get { read("engines") ?? Set(SearchEngine.allCases) }
        nonmutating set { write(newValue, "engines") }
    }
    var appearance: Appearance {
        get { read("appearance") ?? .dark }
        nonmutating set { write(newValue, "appearance") }
    }
    var finishedSetup: Bool {
        get { defaults.bool(forKey: "finishedSetup") }
        nonmutating set { defaults.set(newValue, forKey: "finishedSetup") }
    }

    private func read<Value: Decodable>(_ key: String) -> Value? {
        defaults.data(forKey: key).flatMap { try? JSONDecoder().decode(Value.self, from: $0) }
    }
    private func write<Value: Encodable>(_ value: Value?, _ key: String) {
        defaults.set(value.flatMap { try? JSONEncoder().encode($0) }, forKey: key)
    }
}

enum ExtensionAnswer {
    static func make(for type: String?, from store: Store) -> [String: Any] {
        guard let connection = store.connection else { return ["config": NSNull(), "theme": store.appearance.rawValue] }
        let config: [String: Any] = [
            "word": connection.word,
            "open": connection.openPrefix,
            "engines": SearchEngine.allCases.filter(store.engines.contains).map(\.rawValue)
        ]
        guard type == "popup" else { return ["config": config] }
        return [
            "config": config,
            "manager": connection.origin.absoluteString + "/",
            "theme": store.appearance.rawValue,
            "links": store.links.map { ["name": $0.name, "alias": $0.alias] }
        ]
    }
}
