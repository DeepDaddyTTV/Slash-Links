import Foundation

enum ServerProblem: Error, Equatable {
    case badAddress
    case noAnswer
    case certificate
    case notSlashLinks
    /// The server is Slash-Links, but is set up for another address.
    case otherAddress
}

/// Talks to a Slash-Links server. It only reads.
struct Server {
    enum Links: Equatable { case list([Link]), needsSignIn }
    var session: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 8
        configuration.waitsForConnectivity = false
        return URLSession(configuration: configuration)
    }()

    /// The addresses to try for what someone typed. Without a scheme, https comes first.
    static func candidates(for typed: String) throws -> [URL] {
        let text = typed.trimmingCharacters(in: .whitespacesAndNewlines)
        let hasScheme = text.lowercased().hasPrefix("http://") || text.lowercased().hasPrefix("https://")
        guard !text.isEmpty, hasScheme || !text.contains("://"), !text.contains(where: \.isWhitespace) else { throw ServerProblem.badAddress }
        return try (hasScheme ? [text] : ["https://" + text, "http://" + text]).map {
            guard let url = URL(string: $0), let origin = origin(of: url), url.user == nil, url.password == nil else { throw ServerProblem.badAddress }
            return origin
        }
    }

    static func origin(of url: URL) -> URL? {
        guard let scheme = url.scheme?.lowercased(), ["http", "https"].contains(scheme), let host = url.host(), !host.isEmpty else { return nil }
        var parts = URLComponents()
        parts.scheme = scheme
        parts.host = host.lowercased()
        if let port = url.port, port != (scheme == "https" ? 443 : 80) { parts.port = port }
        return parts.url
    }

    func connect(to typed: String) async throws -> Connection {
        let tries = try Self.candidates(for: typed).map { origin in
            Task { try await identify(origin) }
        }
        defer { tries.forEach { $0.cancel() } }
        var problems: [ServerProblem] = []
        for attempt in tries {
            switch await attempt.result {
            case .success(let connection): return connection
            case .failure(let error): problems.append(error as? ServerProblem ?? .noAnswer)
            }
        }
        // The most useful explanation wins: a reply says more than silence.
        for problem in [ServerProblem.otherAddress, .certificate, .notSlashLinks] where problems.contains(problem) { throw problem }
        throw ServerProblem.noAnswer
    }

    private struct About: Decodable { var app: String; var name: String; var shortHost: String }
    private struct Failure: Decodable { var error: String }
    private struct List: Decodable { var links: [Link] }

    private func identify(_ origin: URL) async throws -> Connection {
        let (data, response) = try await get("api/app", origin)
        let final = response.url.flatMap(Self.origin) ?? origin
        if let about = try? JSONDecoder().decode(About.self, from: data), about.app == "slash-links" {
            guard Connection.isValidWord(about.shortHost) else { throw ServerProblem.notSlashLinks }
            return Connection(origin: final, name: about.name, word: about.shortHost, wordIsFromServer: true)
        }
        guard let failure = try? JSONDecoder().decode(Failure.self, from: data) else { throw ServerProblem.notSlashLinks }
        if failure.error.contains("does not answer to this address") { throw ServerProblem.otherAddress }
        // Version 1.0.0 has no short word to give, so check for its list and start with the usual word.
        guard [401, 404].contains(response.statusCode), (try? await links(at: final)) != nil else { throw ServerProblem.notSlashLinks }
        return Connection(origin: final, name: "Slash-Links", word: "go", wordIsFromServer: false)
    }

    func links(at origin: URL) async throws -> Links {
        let (data, response) = try await get("api/links", origin)
        if response.statusCode == 200, let list = try? JSONDecoder().decode(List.self, from: data) {
            return .list(list.links.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending })
        }
        if response.statusCode == 401, (try? JSONDecoder().decode(Failure.self, from: data)) != nil { return .needsSignIn }
        throw ServerProblem.notSlashLinks
    }

    private func get(_ path: String, _ origin: URL) async throws -> (Data, HTTPURLResponse) {
        var request = URLRequest(url: origin.appending(path: path))
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        do {
            let (data, response) = try await session.data(for: request)
            guard let response = response as? HTTPURLResponse else { throw ServerProblem.noAnswer }
            return (data, response)
        } catch let error as URLError {
            let certificate: [URLError.Code] = [.serverCertificateUntrusted, .serverCertificateHasBadDate, .serverCertificateHasUnknownRoot, .serverCertificateNotYetValid]
            throw certificate.contains(error.code) ? ServerProblem.certificate : .noAnswer
        }
    }
}
