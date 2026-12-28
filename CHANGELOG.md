# Changelog

## Unreleased

- An MCP server, so an agent can help install Slash-Links, change its settings and manage its links.
- An optional API key for programs. Create it on the Sign-in settings page, or set `API_KEY` on the container. It can only manage links unless you give it more.
- Find the apps on your server, or on another device on the same network, from the Add link menu. It can also read names from Traefik. It is off until you turn it on.
- An iPhone and iPad app can read the site name and short address before sign-in, so connecting only needs the server's address.
- The page for a missing shortcut shows your logo and the app's fonts.

## 1.0.0

First release of Slash-Links.

- Short links such as `go/photos`, with a page to add, edit, search and delete them
- Sign-in with a username and password, OAuth, or your own proxy
- Dark and light themes, with your own name, logo, colors, CSS and JavaScript
- Settings pages, or container variables that lock a setting
- Link import with a preview, and export
- Docker image for 64-bit PCs, servers and ARM devices
