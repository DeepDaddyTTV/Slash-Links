# Changelog

## Unreleased

- Find apps on your network from the Add link menu, by IP address or by the names in Traefik, and add several at once. It is off until you turn it on.
- An MCP server, so an agent can help install Slash-Links, change its settings and manage its links.
- An optional access token for the API, set with `API_TOKEN`. It can only manage links unless you give it more.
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
