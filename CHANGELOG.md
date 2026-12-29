# Changelog

## Unreleased

- The Add link menu stays inside the window at every width. It could open past the right edge in narrow windows.

## 1.1.0

- Find the apps on your server, or on another device on the same network, from the Add link menu. It can also read names from Traefik. It is off until you turn it on.
- An MCP server, so an agent can help install Slash-Links, change its settings and manage its links.
- An optional API key for programs. It can only manage links unless you give it more.
- An iPhone and iPad app can read the site name and short address before sign-in.
- The Compose file uses Docker's existing network, so an install can't take a range your home network uses.
- The page for a missing shortcut shows your logo and the app's fonts.
- The Login settings page is now called Sign-in.

## 1.0.0

First release of Slash-Links.

- Short links such as `go/photos`, with a page to add, edit, search and delete them
- Sign-in with a username and password, OAuth, or your own proxy
- Dark and light themes, with your own name, logo, colors, CSS and JavaScript
- Settings pages, or container variables that lock a setting
- Link import with a preview, and export
- Docker image for 64-bit PCs, servers and ARM devices
