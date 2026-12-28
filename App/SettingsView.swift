import SwiftUI

struct SettingsContent: View {
    @Environment(AppModel.self) private var model
    @Environment(\.horizontalSizeClass) private var width
    @State private var changingWord = false
    @State private var word = ""
    @State private var wordIsWrong = false

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            HStack(alignment: .top) {
                Title("Settings")
                Spacer()
                if width == .regular { AppearanceSwitch() }
            }
            if let connection = model.connection {
                VStack(spacing: 0) {
                    row("Server", Text(verbatim: connection.isSample ? "Sample links" : connection.shownAddress).font(connection.isSample ? .sans(15) : .mono(15)).foregroundStyle(connection.isSample ? Color.muted : .words)) {
                        Button("Change", action: model.changeServer).accessibilityLabel("Change server")
                    }
                    divider
                    row("Short word", Text("\(Text(verbatim: connection.word + "/").font(.mono(15)).foregroundStyle(Color.words)) \(connection.wordIsFromServer ? "from your server" : "set in this app")")) {
                        if !connection.wordIsFromServer { Button("Change") { word = connection.word; wordIsWrong = false; changingWord = true }.accessibilityLabel("Change short word") }
                    }
                    divider
                    row("Safari extension", Text(model.extensionIsOn == true ? "On" : model.extensionIsOn == false ? "Off" : "Check it in Safari's settings")) {
                        Button("Open", action: model.openExtensionSettings).accessibilityLabel("Open extension settings")
                    }
                }
                .panelShape()
            }
            Panel(spacing: 8) {
                Heading("Search engines")
                Text("Where Slash-Links looks for a shortcut.").font(.sans(14)).foregroundStyle(Color.muted)
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 140), spacing: 12, alignment: .leading)], alignment: .leading, spacing: 0) {
                    ForEach(SearchEngine.allCases) { engine in
                        let on = model.engines.contains(engine)
                        Button { model.set(engine, on: !on) } label: {
                            HStack(spacing: 12) {
                                Image(systemName: on ? "checkmark.square.fill" : "square").font(.system(size: 20)).foregroundStyle(on ? Color.brand : .outline)
                                Text(engine.label).font(.sans(16))
                            }
                            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(.rect)
                        }
                        .buttonStyle(.plain)
                        .accessibilityRepresentation { Toggle(engine.label, isOn: Binding(get: { on }, set: { model.set(engine, on: $0) })) }
                    }
                }
            }
            HStack {
                SwiftUI.Link("Privacy policy", destination: URL(string: "https://deepdaddyttv.github.io/Slash-Links/app-privacy.html")!)
                Spacer()
                SwiftUI.Link("Help", destination: URL(string: "https://deepdaddyttv.github.io/Slash-Links/app.html")!)
            }
            .font(.sans(16)).underline().foregroundStyle(Color.brand).frame(minHeight: 44)
        }
        .alert("Short word", isPresented: $changingWord) {
            TextField("go", text: $word).textInputAutocapitalization(.never).autocorrectionDisabled()
            Button("Cancel", role: .cancel) {}
            Button("Save") { wordIsWrong = !model.setWord(word) }
        } message: { Text("Use the short address your server is set up with. Most use go.") }
        .alert("That word cannot be used", isPresented: $wordIsWrong) { Button("OK") {} } message: { Text("Use letters, numbers and hyphens, such as go.") }
    }

    private var divider: some View { Color.divider.frame(height: 1) }

    private func row(_ label: String, _ value: Text, @ViewBuilder action: () -> some View) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(label).font(.sans(15, .semibold))
                value.font(.sans(15)).foregroundStyle(Color.muted)
            }
            Spacer()
            action().buttonStyle(TextButton())
        }
        .padding(.horizontal, 20).padding(.vertical, 8).frame(minHeight: 60)
    }
}
