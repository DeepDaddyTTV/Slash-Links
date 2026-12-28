# Slash-Links for Safari

Type `go/photos` in Safari on your iPhone or iPad and open it from your own [Slash-Links](https://github.com/DeepDaddyTTV/Slash-Links) server.

- Works with your server's own address and short word
- Opens the link before the search is sent to your search engine
- Shows and searches your links in the app
- Fits iPhone, iPad and iPhone Duo, open or closed
- Collects nothing

It needs iOS 17 or later, and a Slash-Links server the device can reach over Tailscale, another VPN or the same network. Try it without a server by choosing **Try it with sample links**.

The app lives on the `safari` branch. The server is on `stable` and `dev`, and the branches are never merged into each other.

## How it works

Safari treats `go/photos` as a search. The extension has a redirect rule for each search engine that recognizes a shortcut and opens it on your server instead. Safari applies the rule before the page loads. All other searches are left alone.

The rule works once you set the search engine to **Allow** in Safari's extension settings. With **Ask**, the search is sent.

## Build it

You need a Mac with Xcode 27.1 or later.

1. Get this branch: `git clone -b safari https://github.com/DeepDaddyTTV/Slash-Links.git`
2. Create `Config/Team.xcconfig` with the line `SLASH_LINKS_TEAM = YOURTEAMID`.
3. If you are not the publisher, change the bundle identifiers, and the app group in `Config/SlashLinks.entitlements` and `Shared/Store.swift`.
4. Open `SlashLinks.xcodeproj`. For the `SlashLinks` and `SlashLinksExtension` targets, check under **Signing & Capabilities** that the app group is ticked.
5. Run it on your device.

## Test it

```sh
node --test extension-tests/*.test.mjs
xcodebuild test -project SlashLinks.xcodeproj -scheme SlashLinks -destination 'platform=iOS Simulator,name=iPhone Duo'
```

The first command runs the extension in WebKit, the engine Safari uses. A local proxy answers for the search engines and checks that they never receive a shortcut. It takes about a minute and needs Node 24.

## License

MIT. The fonts are converted from IBM Plex under the SIL Open Font License, in `Fonts/FONT-LICENSE.txt`.
