import XCTest
@testable import SlashLinks

/// Answers requests in place of a network.
final class FakeNetwork: URLProtocol {
    nonisolated(unsafe) static var answers: [String: (Int, String)] = [:]
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        guard let url = request.url, let (status, body) = Self.answers[url.absoluteString] else {
            client?.urlProtocol(self, didFailWithError: URLError(.cannotConnectToHost)); return
        }
        client?.urlProtocol(self, didReceive: HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: nil)!, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(body.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
    override func stopLoading() {}
}

final class ServerTests: XCTestCase {
    private var server: Server {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [FakeNetwork.self]
        return Server(session: URLSession(configuration: configuration))
    }
    private let about = #"{"app":"slash-links","version":"1.1.0","name":"Home","shortHost":"at","listRequiresLogin":false}"#
    private let signIn = #"{"error":"Sign in first."}"#
    override func setUp() { FakeNetwork.answers = [:] }

    private func problem(_ typed: String) async -> ServerProblem? {
        do { _ = try await server.connect(to: typed); return nil } catch { return error as? ServerProblem }
    }

    func testTypedAddresses() throws {
        func tries(_ text: String) throws -> [String] { try Server.candidates(for: text).map(\.absoluteString) }
        XCTAssertEqual(try tries(" Links.example.net "), ["https://links.example.net", "http://links.example.net"])
        XCTAssertEqual(try tries("192.0.2.10:8787"), ["https://192.0.2.10:8787", "http://192.0.2.10:8787"])
        XCTAssertEqual(try tries("https://links.example.net:443/settings?x=1"), ["https://links.example.net"])
        XCTAssertEqual(try tries("http://links.example.net:8787/"), ["http://links.example.net:8787"])
        for wrong in ["", "   ", "two words", "ftp://links.example.net", "https://", "https://me:secret@links.example.net", "slash-links://open"] {
            XCTAssertThrowsError(try Server.candidates(for: wrong), wrong)
        }
    }

    func testConnectsAndReadsTheShortWord() async throws {
        FakeNetwork.answers["https://links.example.net/api/app"] = (200, about)
        let connection = try await server.connect(to: "links.example.net")
        XCTAssertEqual(connection, Connection(origin: URL(string: "https://links.example.net")!, name: "Home", word: "at", wordIsFromServer: true))
    }

    func testFallsBackToHTTP() async throws {
        FakeNetwork.answers["http://192.0.2.10:8787/api/app"] = (200, about)
        let connection = try await server.connect(to: "192.0.2.10:8787")
        XCTAssertEqual(connection.openPrefix, "http://192.0.2.10:8787/open/")
        XCTAssertEqual(connection.shownAddress, "http://192.0.2.10:8787")
    }

    func testVersionOneServersStartWithTheUsualWord() async throws {
        for (status, body, list) in [(401, signIn, (401, signIn)), (401, signIn, (200, #"{"links":[]}"#)), (404, #"{"error":"Not found."}"#, (200, #"{"links":[]}"#))] {
            FakeNetwork.answers = ["https://links.example.net/api/app": (status, body), "https://links.example.net/api/links": list]
            let connection = try await server.connect(to: "links.example.net")
            XCTAssertEqual(connection.word, "go")
            XCTAssertFalse(connection.wordIsFromServer)
        }
    }

    func testExplainsWhatWentWrong() async {
        var found = await problem("links.example.net")
        XCTAssertEqual(found, .noAnswer)
        FakeNetwork.answers["https://links.example.net/api/app"] = (200, "<html>Sign in</html>")
        found = await problem("links.example.net")
        XCTAssertEqual(found, .notSlashLinks)
        FakeNetwork.answers["https://links.example.net/api/app"] = (401, #"{"error":"No."}"#)
        found = await problem("links.example.net")
        XCTAssertEqual(found, .notSlashLinks, "Another app that wants a sign-in")
        FakeNetwork.answers["https://links.example.net/api/app"] = (404, #"{"error":"Slash-Links does not answer to this address. Check BASE_URL and SHORT_HOST."}"#)
        found = await problem("links.example.net")
        XCTAssertEqual(found, .otherAddress)
        found = await problem("not an address")
        XCTAssertEqual(found, .badAddress)
    }

    func testReadsTheList() async throws {
        let origin = URL(string: "https://links.example.net")!
        FakeNetwork.answers["https://links.example.net/api/links"] = (200, #"{"links":[{"name":"wiki","alias":"wiki","target":"https://wiki.example.net"},{"name":"Photos","alias":"photos","target":"https://photos.example.net"}]}"#)
        let list = try await server.links(at: origin)
        guard case .list(let links) = list else { return XCTFail("No list") }
        XCTAssertEqual(links.map(\.alias), ["photos", "wiki"])
        FakeNetwork.answers["https://links.example.net/api/links"] = (401, signIn)
        let locked = try await server.links(at: origin)
        XCTAssertEqual(locked, .needsSignIn)
    }
}
