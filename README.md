<h1><img src="docs/assets/mark.svg" alt="" width="32"> Slash-Links</h1>

Short names for everything on your network. Type `go/photos` in your browser and your photo library opens.

![The link list in dark mode](docs/assets/links-dark.png)

- **One small container.** Links live in a plain file that you can read and back up.
- **Finds your apps.** Search your server or another device, read the names from Traefik, and pick what to add.
- **Sign-in built in.** Username and password, OAuth (OpenID Connect), or your own proxy.
- **Yours to style.** Name, logo, colors, dark and light themes, custom CSS and JavaScript.
- **Fully configurable.** Use the settings pages or container variables.
- **Works with agents.** An MCP server lets an agent help you install it, change settings and manage links.
- **Easy to move.** Import and export with a preview.

## Quick start

Save this as `compose.yaml`, set `BASE_URL` to the address where you will open it, and run `docker compose up -d`.

```yaml
services:
  slash-links:
    image: ghcr.io/deepdaddyttv/slash-links:latest
    restart: unless-stopped
    network_mode: bridge
    ports:
      - "8787:8787"
    environment:
      BASE_URL: https://links.example.net
    volumes:
      - slash-links:/data

volumes:
  slash-links:
```

Open the address and create your account. Then [point `go` at your server](https://deepdaddyttv.github.io/Slash-Links/network.html) so that `go/name` works in the browser.

To try it on one computer first, use `BASE_URL: http://localhost:8787`.

## Versions

Use the `latest` or `stable` tag for the newest release, or `dev` to try work in progress. The `stable` branch holds the release, and changes land on the `dev` branch first.

## Wiki

The [wiki](https://deepdaddyttv.github.io/Slash-Links/) covers [installing](https://deepdaddyttv.github.io/Slash-Links/install.html), [every setting](https://deepdaddyttv.github.io/Slash-Links/settings.html), [OAuth](https://deepdaddyttv.github.io/Slash-Links/sign-in.html), [the MCP server](https://deepdaddyttv.github.io/Slash-Links/mcp.html), [styling](https://deepdaddyttv.github.io/Slash-Links/appearance.html) and [troubleshooting](https://deepdaddyttv.github.io/Slash-Links/troubleshooting.html).

## Development

You need Node.js 24 or newer.

```sh
npm ci
npm test
BASE_URL=http://localhost:8787 DATA_DIR=./data npm start
```

## License

Slash-Links uses the [MIT License](LICENSE). The IBM Plex fonts in `web/fonts` use the [SIL Open Font License](web/fonts/LICENSE.txt).
