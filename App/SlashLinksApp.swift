import SwiftUI

@main
struct SlashLinksApp: App {
    @State private var model: AppModel
    @Environment(\.scenePhase) private var phase

    init() {
        #if DEBUG
        if CommandLine.arguments.contains("-start-fresh") { UserDefaults(suiteName: Store.group)?.removePersistentDomain(forName: Store.group) }
        #endif
        _model = State(initialValue: AppModel())
    }

    var body: some Scene {
        WindowGroup {
            Group {
                switch model.screen {
                case .connect: ConnectView()
                case .safari: SafariSetupView()
                case .main: MainView()
                }
            }
            .foregroundStyle(Color.words)
            .tint(.brand)
            .background(Color.page.ignoresSafeArea())
            .environment(model)
            .preferredColorScheme(model.appearance == .dark ? .dark : .light)
            .transaction { $0.animation = nil }
            .onChange(of: phase, initial: true) { _, now in
                if now == .active { Task { await model.refresh() } }
            }
        }
    }
}
