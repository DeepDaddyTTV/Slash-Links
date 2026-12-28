import SafariServices

/// Answers the extension's scripts with what the app saved. Nothing the scripts send is stored.
final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context: NSExtensionContext) {
        let item = context.inputItems.first as? NSExtensionItem
        let message = item?.userInfo?[SFExtensionMessageKey] as? [String: Any]
        let response = NSExtensionItem()
        response.userInfo = [SFExtensionMessageKey: ExtensionAnswer.make(for: message?["type"] as? String, from: Store())]
        context.completeRequest(returningItems: [response])
    }
}
