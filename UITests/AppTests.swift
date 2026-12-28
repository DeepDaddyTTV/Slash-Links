import XCTest

final class AppTests: XCTestCase {
    @MainActor func testSampleLinksFromFirstStart() {
        let app = XCUIApplication()
        app.launchArguments = ["-start-fresh"]
        app.launch()
        app.buttons["Try it with sample links"].tap()
        XCTAssertTrue(app.staticTexts["Turn it on in Safari"].waitForExistence(timeout: 5))
        app.buttons["I have turned it on"].tap()
        let photos = app.buttons.matching(NSPredicate(format: "label CONTAINS 'go/photos'")).firstMatch
        XCTAssertTrue(photos.waitForExistence(timeout: 5))
        app.textFields["Search links"].tap()
        app.textFields["Search links"].typeText("wik")
        XCTAssertTrue(photos.waitForNonExistence(timeout: 5))
        app.buttons["Settings"].firstMatch.tap()
        XCTAssertTrue(app.switches["Google"].waitForExistence(timeout: 5))
    }

    @MainActor func testAServerThatDoesNotAnswer() {
        let app = XCUIApplication()
        app.launchArguments = ["-start-fresh"]
        app.launch()
        app.textFields["Server address"].tap()
        app.textFields["Server address"].typeText("127.0.0.1:9\n")
        XCTAssertTrue(app.staticTexts["Things to check"].waitForExistence(timeout: 20))
    }
}
