---
title: Settings
---

# Settings

You can change settings on the settings pages, or set them as container variables. A variable always wins, and the settings page shows that field as locked.

To keep a value out of your Compose file, add `_FILE` to any name and point it at a file. This works with Docker secrets, for example `OIDC_CLIENT_SECRET_FILE: /run/secrets/oidc`.

## Container

| Variable | What it sets | Default |
|---|---|---|
| `BASE_URL` | Address of the link manager. Container only. | Required |
| `PORT` | Port inside the container. Container only. | `8787` |
| `DATA_DIR` | Folder for links and settings. Container only. | `/data` |
| `TRUSTED_PROXIES` | Addresses or networks of your proxies, separated by commas. Container only. | Empty |
| `ADMIN_USERNAME` | Username of the account. Set it together with the password. Container only. | Empty |
| `ADMIN_PASSWORD` | Password of the account. Container only. | Empty |
| `API_KEY` | API key for the API and the [MCP server](mcp.html), at least 32 characters. It locks the API key card on the settings page. Container only. | Empty |
| `API_KEY_ACCESS` | `links` lets the key manage links. `admin` adds settings, import and export. Only counts for `API_KEY`. Container only. | `links` |
| `OIDC_ALLOW_HTTP` | `true` allows an OAuth provider without HTTPS. Container only. | `false` |

## General

| Variable | What it sets | Default |
|---|---|---|
| `SHORT_HOST` | The word before the slash. | `go` |
| `DASHBOARD_ALIAS` | The shortcut that opens the link list. | `go` |
| `NOT_FOUND` | `offer` to create a missing shortcut, or show a `page`. | `offer` |

If you change the short address, it needs its own DNS entry too. See [Make go/ work](network.html).

## Sign-in

| Variable | What it sets | Default |
|---|---|---|
| `AUTH_METHOD` | `forms`, `oidc` or `external`. | `forms` |
| `AUTH_REQUIRED` | `enabled` or `disabled_for_local`. | `enabled` |
| `LIST_REQUIRES_LOGIN` | Whether seeing the list needs a sign-in. | `true` |
| `REDIRECTS_REQUIRE_LOGIN` | Whether following a shortcut needs a sign-in. | `false` |
| `OIDC_NAME` | Name on the OAuth button. | `OAuth` |
| `OIDC_ISSUER` | Issuer address of the provider. | Empty |
| `OIDC_CLIENT_ID` | Client ID from the provider. | Empty |
| `OIDC_CLIENT_SECRET` | Client secret from the provider. | Empty |
| `OIDC_SCOPES` | What to ask the provider for. | `openid profile email` |
| `OIDC_GROUPS_CLAIM` | Where the provider lists groups. | `groups` |
| `OIDC_ALLOWED_GROUPS` | Groups that may sign in, separated by commas. | Empty |
| `OIDC_ALLOWED_EMAILS` | Verified email addresses that may sign in, separated by commas. | Empty |
| `OIDC_ADMIN_GROUP` | Group that may change settings. | Empty |

[Sign-in](sign-in.html) explains these in detail.

## Find apps

| Variable | What it sets | Default |
|---|---|---|
| `DISCOVERY` | `true` adds Find apps to the Add link menu. | `false` |
| `DISCOVERY_HOST` | Address of your server, where every search starts. | Empty |
| `DISCOVERY_PORTS` | Ports to check, separated by commas. Empty uses the usual app ports. | Empty |
| `DISCOVERY_PROXY` | Where to read names from: `none` or `traefik`. | `none` |
| `DISCOVERY_PROXY_URL` | API address of the proxy. | Empty |
| `DISCOVERY_PROXY_USERNAME` | Username for the proxy's API, if it has one. | Empty |
| `DISCOVERY_PROXY_PASSWORD` | Password for the proxy's API. | Empty |

[Find apps](find-apps.html) explains these in detail.

## Appearance

| Variable | What it sets | Default |
|---|---|---|
| `APP_NAME` | Name of your Slash-Links. | `Slash-Links` |
| `TAGLINE` | Line under the name on the sign-in page. | Empty |
| `THEME` | Starting theme: `dark`, `light` or `auto`. | `dark` |
| `ACCENT_COLOR` | Accent color of the light theme. | `#0A6E52` |
| `BACKGROUND_COLOR` | Background color of the light theme. | `#F3F6F4` |
| `PANEL_COLOR` | Panel color of the light theme. | `#FFFFFF` |
| `TEXT_COLOR` | Text color of the light theme. | `#13201B` |
| `BORDER_COLOR` | Border color of the light theme. | `#D5DEDA` |
| `DARK_ACCENT_COLOR` | Accent color of the dark theme. | `#5CCBA1` |
| `DARK_BACKGROUND_COLOR` | Background color of the dark theme. | `#101614` |
| `DARK_PANEL_COLOR` | Panel color of the dark theme. | `#19211E` |
| `DARK_TEXT_COLOR` | Text color of the dark theme. | `#EDF3F0` |
| `DARK_BORDER_COLOR` | Border color of the dark theme. | `#2F3B37` |

[Appearance](appearance.html) covers logos, custom CSS and JavaScript.
