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
| `POST /api/discovery` | Starts a search for apps on your server. Add `address` to search another device on the same network. Admins only. |
| `GET /api/discovery` | Shows the progress and results of the last search. Admins only. |
| `DELETE /api/discovery` | Stops the search and keeps what it found. Admins only. |
| `GET /api/app` | Gives the site name, version and short address, and whether the list needs a sign-in. No sign-in needed. |
| `GET /open/ALIAS` | Opens a shortcut through the manager address, for devices that do not know the short address. |
| `GET /healthz` | Answers 200 when the links can be read, and 503 when they cannot. No sign-in needed. |

Errors come back as `{"error": "..."}` with a matching status code.
