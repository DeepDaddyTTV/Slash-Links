---
title: API
---

# API

The pages use a small JSON API on the manager address. It uses the same sign-in cookie as the pages. Requests that change something must also send an `Origin` header with the manager address.

| Request | What it does |
|---|---|
| `GET /api/links` | Lists links. Add `?q=text` to search. |
| `POST /api/links` | Adds a link with `name`, `alias` and `target`. |
| `PUT /api/links/ALIAS` | Changes a link. |
| `DELETE /api/links/ALIAS` | Deletes a link. |
| `GET /api/export` | Exports all links. Admins only. |
| `POST /api/import` | Adds the links in `data`. `mode` is `preview`, `skip` or `replace`. Admins only. |
| `GET /api/settings` | Shows every setting, without secrets. Admins only. |
| `PUT /api/settings` | Changes the settings you send. Admins only. |
| `GET /api/custom` | Shows the custom `css` and `js`. Admins only. |
| `PUT /api/custom` | Replaces the custom `css` and `js`. Admins only. |
| `PUT /api/logo` | Replaces the logo with the SVG or PNG you send. Admins only. |
| `DELETE /api/logo` | Brings back the default logo. Admins only. |
| `POST /api/discovery` | Starts a search for apps on your server. Add `address` to search another device on the same network. Admins only. |
| `GET /api/discovery` | Shows the progress and results of the last search. Admins only. |
| `DELETE /api/discovery` | Stops the search and keeps what it found. Admins only. |
| `GET /api/app` | Gives the site name, version and short address, and whether the list needs a sign-in. No sign-in needed. |
| `GET /open/ALIAS` | Opens a shortcut through the manager address, for devices that do not know the short address. |
| `GET /healthz` | Answers 200 when the links can be read, and 503 when they cannot. No sign-in needed. |

## API key

Programs can use a key instead of the cookie. Set `API_KEY` on the container and send it as `Authorization: Bearer KEY`. The `Origin` header is still needed for changes.

| `API_KEY_ACCESS` | What the key may do |
|---|---|
| `links` | See, add, change and delete links |
| `admin` | Also import, export, and find apps, and change the general settings, Find apps, appearance, logo, custom CSS and custom JavaScript |

A key cannot change the sign-in or the account, and it does not open the pages. Custom JavaScript runs with the sign-in of everyone who opens the list, admins included, so treat an `admin` key like a password. With a key, `GET /api/app` also shows its access.

Errors come back as `{"error": "..."}` with a matching status code.
