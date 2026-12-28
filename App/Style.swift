import SwiftUI

extension Color {
    private static func pair(_ dark: UInt32, _ light: UInt32) -> Color {
        func color(_ hex: UInt32) -> UIColor {
            UIColor(red: CGFloat(hex >> 16 & 255) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: 1)
        }
        return Color(uiColor: UIColor { $0.userInterfaceStyle == .light ? color(light) : color(dark) })
    }
    static let brand = pair(0x5CCBA1, 0x0A6E52)
    static let onBrand = pair(0x000000, 0xFFFFFF)
    static let page = pair(0x101614, 0xF3F6F4)
    static let panel = pair(0x19211E, 0xFFFFFF)
    static let selected = pair(0x21352E, 0xE2EEEA)
    static let words = pair(0xEDF3F0, 0x13201B)
    static let muted = pair(0xAFB5B2, 0x525C58)
    static let divider = pair(0x2F3B37, 0xD5DEDA)
    static let outline = pair(0x838A87, 0x89908D)
    static let danger = pair(0xFF9C94, 0xA3231F)
    static let mark = pair(0x0A6E52, 0x0A6E52)
}

extension Font {
    static func sans(_ size: CGFloat, _ weight: Font.Weight = .regular, relativeTo style: TextStyle = .body) -> Font {
        .custom(weight == .bold ? "SlashSans-Bold" : weight == .semibold ? "SlashSans-SemiBold" : "SlashSans-Regular", size: size, relativeTo: style)
    }
    static func mono(_ size: CGFloat) -> Font { .custom("SlashMono-Medium", size: size, relativeTo: .body) }
}

struct Mark: View {
    var body: some View {
        RoundedRectangle(cornerRadius: 8).fill(Color.mark).frame(width: 36, height: 36)
            .overlay {
                Path { $0.move(to: CGPoint(x: 22.5, y: 7.5)); $0.addLine(to: CGPoint(x: 13.5, y: 28.5)) }
                    .stroke(.white, style: StrokeStyle(lineWidth: 5, lineCap: .round))
            }
            .accessibilityHidden(true)
    }
}

struct Brand: View {
    var body: some View {
        HStack(spacing: 12) { Mark(); Text("Slash-Links").font(.sans(18, .bold)) }
            .accessibilityElement(children: .combine)
    }
}

struct MainButton: ButtonStyle {
    var wide = true
    @Environment(\.isEnabled) private var isEnabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.sans(16, .semibold)).foregroundStyle(Color.onBrand)
            .padding(.horizontal, 18).padding(.vertical, 8)
            .frame(maxWidth: wide ? .infinity : nil, minHeight: 48)
            .background(Color.brand, in: .rect(cornerRadius: 8))
            .opacity(isEnabled ? configuration.isPressed ? 0.8 : 1 : 0.55)
    }
}

struct PlainButton: ButtonStyle {
    var wide = false
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.sans(16, .semibold)).foregroundStyle(Color.words)
            .multilineTextAlignment(.center)
            .padding(.horizontal, 18).padding(.vertical, 8)
            .frame(maxWidth: wide ? .infinity : nil, minHeight: 48)
            .background(Color.panel, in: .rect(cornerRadius: 8))
            .overlay { RoundedRectangle(cornerRadius: 8).strokeBorder(configuration.isPressed ? Color.words : .outline) }
            .contentShape(.rect)
    }
}

struct TextButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.sans(16)).underline().foregroundStyle(configuration.isPressed ? Color.words : .brand)
            .frame(minHeight: 44).contentShape(.rect)
    }
}

struct Panel<Content: View>: View {
    var spacing: CGFloat = 20
    @ViewBuilder var content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: spacing) { content }
            .padding(20).frame(maxWidth: .infinity, alignment: .leading)
            .panelShape()
    }
}

extension View {
    func panelShape() -> some View {
        background(Color.panel, in: .rect(cornerRadius: 12))
            .clipShape(.rect(cornerRadius: 12))
            .overlay { RoundedRectangle(cornerRadius: 12).strokeBorder(Color.divider) }
    }
    func fieldShape(isWrong: Bool = false) -> some View {
        padding(.horizontal, 14).frame(minHeight: 48)
            .background(Color.panel, in: .rect(cornerRadius: 8))
            .overlay { RoundedRectangle(cornerRadius: 8).strokeBorder(isWrong ? Color.danger : .outline) }
    }
}

struct Notice<Content: View>: View {
    var isProblem = false
    @ViewBuilder var content: Content
    var body: some View {
        content.font(.sans(15)).foregroundStyle(isProblem ? Color.danger : .words)
            .padding(.horizontal, 16).padding(.vertical, 12).frame(maxWidth: .infinity, alignment: .leading)
            .background(isProblem ? Color.panel : .selected, in: .rect(cornerRadius: 8))
            .overlay { RoundedRectangle(cornerRadius: 8).strokeBorder(isProblem ? Color.danger : .divider) }
    }
}

struct Title: View {
    var text: String
    var note: Text?
    @Environment(\.horizontalSizeClass) private var width
    init(_ text: String, note: Text? = nil) { self.text = text; self.note = note }
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(text).font(.sans(width == .regular ? 34 : 30, .bold, relativeTo: .largeTitle)).tracking(-0.6).accessibilityAddTraits(.isHeader)
            if let note { note.font(.sans(16)).foregroundStyle(Color.muted) }
        }
        .fixedSize(horizontal: false, vertical: true)
    }
}

struct Heading: View {
    var text: String
    init(_ text: String) { self.text = text }
    var body: some View { Text(text).font(.sans(20, .bold, relativeTo: .title3)).accessibilityAddTraits(.isHeader) }
}

struct Steps: View {
    var items: [(title: String, note: String)]
    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            ForEach(items.indices, id: \.self) { index in
                HStack(alignment: .top, spacing: 14) {
                    Text("\(index + 1)").font(.sans(15, .semibold)).foregroundStyle(Color.brand)
                        .frame(minWidth: 28, minHeight: 28).background(Color.selected, in: .rect(cornerRadius: 8))
                    VStack(alignment: .leading, spacing: 4) {
                        Text(items[index].title).font(.sans(16, .semibold)).padding(.top, 2)
                        Text(items[index].note).font(.sans(15)).foregroundStyle(Color.muted)
                    }
                    .fixedSize(horizontal: false, vertical: true)
                }
                .accessibilityElement(children: .combine)
            }
        }
    }
}

struct AppearanceSwitch: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        Button { model.appearance = model.appearance == .dark ? .light : .dark } label: {
            Image(systemName: model.appearance == .dark ? "sun.max" : "moon").font(.system(size: 18))
                .frame(width: 44, height: 44)
                .overlay { RoundedRectangle(cornerRadius: 8).strokeBorder(Color.divider) }
                .contentShape(.rect)
        }
        .foregroundStyle(Color.words)
        .accessibilityLabel(model.appearance == .dark ? "Switch to light mode" : "Switch to dark mode")
    }
}
