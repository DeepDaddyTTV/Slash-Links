import XCTest
@testable import SlashLinks

final class StoreTests: XCTestCase {
    private func store() -> Store {
        let name = "test-\(UUID().uuidString)"
        addTeardownBlock { UserDefaults.standard.removePersistentDomain(forName: name) }
        return Store(defaults: UserDefaults(suiteName: name))
    }
    private let connection = Connection(origin: URL(string: "https://links.example.net")!, name: "Home", word: "at", wordIsFromServer: true)

    func testTheExtensionGetsNothingBeforeConnecting() {
        let answer = ExtensionAnswer.make(for: "popup", from: store())
        XCTAssertTrue(answer["config"] is NSNull)
        XCTAssertNil(answer["links"])
    }

    func testTheExtensionGetsTheServerWordAndChosenSearchEngines() throws {
        let store = store()
        store.connection = connection
        store.engines = [.bing, .google]
        store.links = [Link(name: "Photos", alias: "photos", target: "https://photos.example.net")]
        let config = try XCTUnwrap(ExtensionAnswer.make(for: "config", from: store)["config"] as? [String: Any])
        XCTAssertEqual(config["word"] as? String, "at")
        XCTAssertEqual(config["open"] as? String, "https://links.example.net/open/")
        XCTAssertEqual(config["engines"] as? [String], ["google", "bing"])
        let popup = ExtensionAnswer.make(for: "popup", from: store)
        XCTAssertEqual(popup["manager"] as? String, "https://links.example.net/")
        XCTAssertEqual(popup["links"] as? [[String: String]], [["name": "Photos", "alias": "photos"]])
        XCTAssertTrue(PropertyListSerialization.propertyList(popup, isValidFor: .binary), "Safari can only pass on plain values")
    }

    func testWhatIsSavedIsReadBack() {
        let store = store()
        store.connection = connection
        store.appearance = .light
        XCTAssertEqual(store.connection, connection)
        XCTAssertEqual(store.appearance, .light)
        store.connection = nil
        XCTAssertNil(store.connection)
    }

    func testShortWords() {
        for word in ["go", "at", "go.home", "my-links", "1"] { XCTAssertTrue(Connection.isValidWord(word), word) }
        for word in ["", "go/", "Go", "-go", "go home", "go..home", "gö"] { XCTAssertFalse(Connection.isValidWord(word), word) }
    }
}
