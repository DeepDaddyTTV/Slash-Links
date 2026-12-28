import Foundation

struct Link: Codable, Hashable, Identifiable {
    var name: String
    var alias: String
    var target: String
    var id: String { alias }
}

enum SearchEngine: String, CaseIterable, Codable, Identifiable {
    case google, bing, duckduckgo, yahoo, ecosia, brave
    var id: String { rawValue }
    var label: String {
        switch self {
        case .google: "Google"
        case .bing: "Bing"
        case .duckduckgo: "DuckDuckGo"
        case .yahoo: "Yahoo"
        case .ecosia: "Ecosia"
        case .brave: "Brave"
        }
    }
}

/// The server someone connected to, or the built-in samples.
struct Connection: Codable, Equatable {
    /// Scheme, host and port, such as https://links.example.net
    var origin: URL
    var name: String
    /// The part before the slash, such as go.
    var word: String
    /// False for servers that cannot tell the app their short word, so the person can set it.
    var wordIsFromServer: Bool
    var isSample = false

    /// Shortcuts open through the server's own address, so the device does not need to know the short word.
    var openPrefix: String { isSample ? "\(origin.absoluteString)/?sample=" : "\(origin.absoluteString)/open/" }
    /// What to show people: the address without https://, but with http:// so that is visible.
    var shownAddress: String {
        origin.scheme == "https" ? String(origin.absoluteString.dropFirst("https://".count)) : origin.absoluteString
    }

    func address(for link: Link) -> URL? { URL(string: openPrefix + link.alias) }

    static let sample = Connection(origin: URL(string: "https://deepdaddyttv.github.io/Slash-Links")!, name: "Sample links", word: "go", wordIsFromServer: true, isSample: true)
    static let sampleLinks = ["Calendar", "Photos", "Recipes", "Router", "Watch", "Wiki"].map {
        Link(name: $0, alias: $0.lowercased(), target: "https://\($0.lowercased()).example.net")
    }

    static func isValidWord(_ text: String) -> Bool {
        text.count <= 253 && text.wholeMatch(of: /[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*/) != nil
    }
}
