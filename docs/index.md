---
title: Overview
---

# Slash-Links

Slash-Links gives every site and app on your network a short name. Type `go/photos` in your browser and it opens your photo library, wherever that lives.

You run it yourself in one Docker container. It has a page where you add, edit and search links, a sign-in page, and settings for its name, colors and styling.

## Start here

1. [Install the container](install.html).
2. [Make `go/` work](network.html) on your devices.
3. [Choose how people sign in](sign-in.html).
4. [Find the apps on your network](find-apps.html) and add them.
5. [Make it look like yours](appearance.html).

## How it works

The container answers to two addresses:

| Address | Example | What it does |
|---|---|---|
| Manager address | `https://links.example.net` | Shows the links and the settings. Protected by a sign-in. |
| Short address | `http://go` | Sends `go/photos` to the saved address. It does nothing else. |

Slash-Links only tells the browser where to go. The site you open keeps its own sign-in and rules.
