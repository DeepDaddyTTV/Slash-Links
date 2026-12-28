import SwiftUI

/// One column on a phone. On a wide screen, such as an open iPhone Duo, the help moves to its own side.
struct SetupLayout<Content: View, Side: View, Actions: View>: View {
    @ViewBuilder var content: Content
    @ViewBuilder var side: Side
    @ViewBuilder var actions: Actions
    @Environment(\.horizontalSizeClass) private var width

    var body: some View {
        if width == .regular {
            TwoSides(sideShare: 0.58, sideFirst: false) {
                GeometryReader { space in
                    ScrollView {
                        VStack(alignment: .leading, spacing: 20) { Brand(); content; actions }
                            .frame(maxWidth: 520, alignment: .leading)
                            .frame(maxWidth: .infinity, minHeight: max(0, space.size.height - 64))
                            .padding(32)
                    }
                    .scrollBounceBehavior(.basedOnSize)
                }
            } side: {
                GeometryReader { space in
                    ScrollView {
                        VStack(alignment: .leading, spacing: 20) { side }
                            .frame(maxWidth: 420, minHeight: max(0, space.size.height - 64), alignment: .leading)
                            .frame(maxWidth: .infinity)
                            .padding(32)
                    }
                    .scrollBounceBehavior(.basedOnSize)
                }
            }
        } else {
            ScrollView {
                VStack(alignment: .leading, spacing: 24) { Brand(); content; Panel { side } }
                    .padding(.horizontal, 16).padding(.vertical, 24)
            }
            .scrollBounceBehavior(.basedOnSize)
            .scrollDismissesKeyboard(.interactively)
            .safeAreaInset(edge: .bottom) {
                actions.padding(.horizontal, 16).padding(.vertical, 12).frame(maxWidth: .infinity).background(Color.page)
            }
        }
    }
}

struct ConnectView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.horizontalSizeClass) private var width
    @FocusState private var typing: Bool

    var body: some View {
        @Bindable var model = model
        SetupLayout {
            Title("Connect to your server", note: Text("Enter the address where you open Slash-Links in a browser."))
            if let problem = model.problem {
                Notice(isProblem: true) { Text("\(Text(problem.title).font(.sans(15, .semibold))) \(problem.advice)") }
                    .accessibilityIdentifier("problem")
            }
            VStack(alignment: .leading, spacing: 8) {
                Text("Server address").font(.sans(15, .semibold))
                TextField("", text: $model.typedAddress, prompt: Text(verbatim: "links.example.net").foregroundStyle(Color.muted))
                    .font(.mono(16)).textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL).submitLabel(.go)
                    .focused($typing).onSubmit(connect)
                    .fieldShape(isWrong: model.problem != nil)
                    .accessibilityLabel("Server address")
                Text("A name or an IP address. Add the port if you use one, such as \(Text(verbatim: "192.0.2.10:8787").font(.mono(14)).foregroundStyle(Color.words)).")
                    .font(.sans(14)).foregroundStyle(Color.muted)
            }
        } side: {
            if model.problem == .noAnswer {
                Heading("Things to check")
                Steps(items: [
                    ("Tailscale", "Open the Tailscale app and check that it is connected."),
                    ("Wi-Fi", "Or join the same network as your server."),
                    ("Local network access", "Allow it for Slash-Links in Settings.")
                ])
                Button("Open Settings") { AppModel.openAppSettings() }.buttonStyle(TextButton())
            } else {
                Heading("Can this device reach it?")
                Text("Your server stays private, so this device needs a way in. Either one works:").font(.sans(15)).foregroundStyle(Color.muted)
                VStack(alignment: .leading, spacing: 8) {
                    Text("\(Text("Away from home:").font(.sans(15, .semibold))) turn on Tailscale or your own VPN.")
                    Text("\(Text("At home:").font(.sans(15, .semibold))) join the same Wi-Fi network.")
                }
                .font(.sans(15))
            }
        } actions: {
            let choices = Group {
                Button(action: connect) {
                    Text(model.isConnecting ? "Connecting…" : model.problem == nil ? "Connect" : "Try again")
                }
                .buttonStyle(MainButton(wide: width != .regular))
                .disabled(model.isConnecting || model.typedAddress.trimmingCharacters(in: .whitespaces).isEmpty)
                if model.connection == nil || model.connection?.isSample == true {
                    if width == .regular { Button("Try it with sample links", action: model.useSamples).buttonStyle(PlainButton()) }
                    else { Button("Try it with sample links", action: model.useSamples).buttonStyle(TextButton()) }
                }
                if model.connection != nil { Button("Cancel", action: model.cancelChange).buttonStyle(TextButton()) }
            }
            if width == .regular { HStack(spacing: 12) { choices } } else { VStack(spacing: 4) { choices } }
        }
    }

    private func connect() {
        typing = false
        Task { await model.connect() }
    }
}

extension ServerProblem {
    var title: String {
        switch self {
        case .badAddress: "That is not an address."
        case .noAnswer: "Your server did not answer."
        case .certificate: "This server's certificate is not trusted."
        case .notSlashLinks: "That address is not Slash-Links."
        case .otherAddress: "Your server uses another address."
        }
    }
    var advice: String {
        switch self {
        case .badAddress: "Enter a name such as links.example.net."
        case .noAnswer: "Nothing has been changed."
        case .certificate: "Install the certificate on this device, or start the address with http:// if your server allows it."
        case .notSlashLinks: "Something else answered. If a sign-in page protects the server, this app cannot get past it."
        case .otherAddress: "Enter the one in its BASE_URL setting."
        }
    }
}

struct SafariSetupView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.horizontalSizeClass) private var width

    var body: some View {
        SetupLayout {
            Notice {
                if model.connection?.isSample == true { Text("Sample links are on. They open the project's website.") }
                else { Text("Connected to \(Text(verbatim: model.connection?.shownAddress ?? "").font(.mono(15))).") }
            }
            Title("Turn it on in Safari", note: Text("Then you can type \(Text(verbatim: "\(model.connection?.word ?? "go")/photos").font(.mono(16)).foregroundStyle(Color.words)) in the address bar."))
            if model.extensionIsOn == true { Notice { Text("The extension is on. Check that your search engine is set to Allow.") } }
        } side: {
            Steps(items: [
                ("Open the extension settings", "The button takes you there. You can also go to Settings, Apps, Safari, Extensions."),
                ("Turn on Allow Extension", "It is off until you do this."),
                ("Set your search engine to Allow", "Safari treats a shortcut as a search. With Allow, Slash-Links opens your link before the search is sent.")
            ])
            Text("Other searches are not changed, and nothing you search for is saved or shared.").font(.sans(14)).foregroundStyle(Color.muted)
        } actions: {
            let choices = Group {
                Button("Open extension settings", action: model.openExtensionSettings).buttonStyle(MainButton(wide: width != .regular))
                if width == .regular { Button("I have turned it on", action: model.finishSetup).buttonStyle(PlainButton()) }
                else { Button("I have turned it on", action: model.finishSetup).buttonStyle(TextButton()) }
            }
            if width == .regular { HStack(spacing: 12) { choices } } else { VStack(spacing: 4) { choices } }
        }
    }
}
