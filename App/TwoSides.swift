import SwiftUI

/// Two columns that meet at the fold when a foldable is partly closed, so nothing sits across the hinge.
struct TwoSides<Main: View, Side: View>: View {
    /// How much of the width the first column takes when there is no fold to respect.
    var sideShare: CGFloat
    var sideFirst: Bool
    @ViewBuilder var main: Main
    @ViewBuilder var side: Side

    var body: some View {
        GeometryReader { space in
            let fold = fold(in: space)
            let first = fold?.minX ?? (sideFirst ? min(360, space.size.width * sideShare) : space.size.width * sideShare)
            HStack(spacing: 0) {
                Group { if sideFirst { side } else { main } }.frame(width: first)
                    .background { if sideFirst { panel(.leading) } }
                if let fold { Color.clear.frame(width: fold.width) }
                Group { if sideFirst { main } else { side } }.frame(maxWidth: .infinity)
                    .background { if !sideFirst { panel(.trailing) } }
            }
        }
    }

    private func panel(_ edge: Edge.Set) -> some View {
        Color.panel
            .overlay(alignment: edge == .leading ? .trailing : .leading) { Color.divider.frame(width: 1) }
            .ignoresSafeArea(edges: [.vertical, edge])
    }

    private func fold(in space: GeometryProxy) -> CGRect? {
        #if compiler(>=6.4)
        guard #available(iOS 27.1, *) else { return nil }
        return space.reservedRegions(kind: .division).first { region in
            region.isActive && region.frame.height > region.frame.width
                && region.frame.minX > 240 && space.size.width - region.frame.maxX > 240
        }?.frame
        #else
        return nil
        #endif
    }
}
