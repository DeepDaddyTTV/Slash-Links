import SwiftUI

struct MainView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.horizontalSizeClass) private var width

    var body: some View {
        if width == .regular {
            TwoSides(sideShare: 0.4, sideFirst: true) {
                switch model.page {
                case .links: LinkDetail()
                case .settings: ScrollView { SettingsContent().frame(maxWidth: 560).padding(28).frame(maxWidth: .infinity) }
                }
            } side: {
                VStack(alignment: .leading, spacing: 14) {
                    Brand()
                    PageMenu()
                    LinkList(selects: true)
                }
                .padding(.leading, 24).padding(.trailing, 16).padding(.vertical, 20)
                .frame(maxHeight: .infinity, alignment: .top)
            }
        } else {
            VStack(spacing: 0) {
                VStack(alignment: .leading, spacing: 10) {
                    HStack { Brand(); Spacer(); AppearanceSwitch() }
                    PageMenu()
                }
                .padding(.horizontal, 16).padding(.vertical, 12)
                .background(Color.panel.ignoresSafeArea(edges: [.top, .horizontal]))
                .overlay(alignment: .bottom) { Color.divider.frame(height: 1).ignoresSafeArea(edges: .horizontal) }
                ScrollView {
                    Group {
                        switch model.page {
                        case .links:
                            VStack(alignment: .leading, spacing: 24) {
                                Title("Links", note: Text("Tap a link, or type its shortcut in Safari."))
                                LinkList(selects: false)
                                ManageButton().buttonStyle(PlainButton(wide: true))
                            }
                        case .settings: SettingsContent()
                        }
                    }
                    .padding(.horizontal, 16).padding(.vertical, 24)
                }
                .scrollDismissesKeyboard(.immediately)
                .refreshable { await model.refresh() }
            }
        }
    }
}

private struct PageMenu: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        HStack(spacing: 4) {
            ForEach(AppModel.Page.allCases, id: \.self) { page in
                let on = model.page == page
                Button(page.rawValue) { model.page = page }
                    .font(.sans(15, .semibold)).foregroundStyle(on ? Color.brand : .muted)
                    .padding(.horizontal, 14).frame(minHeight: 44)
                    .background(on ? Color.selected : .clear, in: .rect(cornerRadius: 8))
                    .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
    }
}

private struct ManageButton: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL
    var body: some View {
        if let connection = model.connection {
            Button(connection.isSample ? "Set up your own server" : "Add or change links on your server") { openURL(connection.origin) }
        }
    }
}

struct LinkList: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL
    var selects: Bool

    var body: some View {
        @Bindable var model = model
        VStack(spacing: 0) {
            TextField("", text: $model.search, prompt: Text("Search links").foregroundStyle(Color.muted))
                .font(.sans(16)).textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.search)
                .fieldShape().padding(.horizontal, 16).padding(.vertical, 14)
                .accessibilityLabel("Search links")
            if let message { Text(message).font(.sans(15)).foregroundStyle(Color.muted).multilineTextAlignment(.center).padding(20).frame(maxWidth: .infinity).overlay(alignment: .top) { Color.divider.frame(height: 1) } }
            if selects { ScrollView { rows }.scrollBounceBehavior(.basedOnSize).fixedSize(horizontal: false, vertical: model.matches.count < 5) } else { rows }
        }
        .panelShape()
    }

    private var message: String? {
        switch model.listState {
        case .loading where model.links.isEmpty: "Loading links…"
        case .needsSignIn: "Your server asks for a sign-in before it shows the list. Your shortcuts still work in Safari."
        case .failed: model.links.isEmpty ? "Your server did not answer. Check Tailscale or Wi-Fi." : "Your server did not answer. These are the links from last time."
        default: model.links.isEmpty ? "There are no links yet." : model.matches.isEmpty ? "No links match." : nil
        }
    }

    private var rows: some View {
        LazyVStack(spacing: 0) {
            ForEach(model.matches) { link in
                let on = selects && model.page == .links && model.selected == link
                Button {
                    if selects { model.selectedAlias = link.alias; model.page = .links }
                    else if let url = model.connection?.address(for: link) { openURL(url) }
                } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(link.name).font(.sans(16, .semibold))
                        Text(verbatim: "\(model.connection?.word ?? "go")/\(link.alias)").font(.mono(15)).foregroundStyle(Color.brand)
                    }
                    .padding(.horizontal, 20).padding(.vertical, 10)
                    .frame(maxWidth: .infinity, minHeight: 66, alignment: .leading)
                    .background(on ? Color.selected : .clear)
                    .overlay(alignment: .top) { Color.divider.frame(height: 1) }
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
                .accessibilityHint(selects ? "" : "Opens in Safari")
            }
        }
    }
}

private struct LinkDetail: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL
    @State private var copied: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                if let link = model.selected, let connection = model.connection {
                    let shortcut = "\(connection.word)/\(link.alias)"
                    HStack(alignment: .top) {
                        VStack(alignment: .leading, spacing: 6) {
                            Title(link.name)
                            Text(verbatim: shortcut).font(.mono(18)).foregroundStyle(Color.brand)
                        }
                        Spacer()
                        AppearanceSwitch()
                    }
                    Panel {
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Address").font(.sans(15, .semibold))
                            Text(verbatim: link.target).font(.sans(15)).foregroundStyle(Color.muted).textSelection(.enabled)
                        }
                        ViewThatFits(in: .horizontal) {
                            HStack(spacing: 12) { buttons(link, shortcut) }
                            VStack(alignment: .leading, spacing: 12) { buttons(link, shortcut) }
                        }
                    }
                } else {
                    HStack(alignment: .top) { Title("Links"); Spacer(); AppearanceSwitch() }
                }
                Panel(spacing: 8) {
                    if model.connection?.isSample == true {
                        Heading("Sample links")
                        Text("These show how the app works. They open the Slash-Links website.").font(.sans(15)).foregroundStyle(Color.muted)
                    } else if model.listState == .failed {
                        Heading("Not connected")
                        Text("This device cannot reach \(address). Check Tailscale or Wi-Fi.").font(.sans(15)).foregroundStyle(Color.muted)
                        Button("Try again") { Task { await model.refresh() } }.buttonStyle(TextButton())
                    } else {
                        Heading("Connected")
                        Text("This device can reach \(address).").font(.sans(15)).foregroundStyle(Color.muted)
                    }
                    ManageButton().buttonStyle(TextButton())
                }
            }
            .frame(maxWidth: 640).padding(28).frame(maxWidth: .infinity)
        }
        .scrollBounceBehavior(.basedOnSize)
    }

    private var address: Text { Text(verbatim: model.connection?.shownAddress ?? "").font(.mono(15)).foregroundStyle(Color.words) }

    @ViewBuilder private func buttons(_ link: Link, _ shortcut: String) -> some View {
        Button("Open in Safari") { if let url = model.connection?.address(for: link) { openURL(url) } }.buttonStyle(MainButton(wide: false))
        Button(copied == shortcut ? "Copied" : "Copy shortcut") { UIPasteboard.general.string = shortcut; copied = shortcut }.buttonStyle(PlainButton())
    }
}
