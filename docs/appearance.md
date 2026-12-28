---
title: Appearance
---

# Appearance

Open Settings, Appearance to change the name, tagline, logo, colors and theme. Everything applies to this container only.

## Dark and light

Slash-Links starts in dark mode. The button at the top right switches between dark and light, and each browser remembers its choice. "Starting theme" sets what people see before they choose.

Each theme has its own colors. Leave a color empty to use the default.

## Custom CSS and JavaScript

Add your own under Custom code. They are saved as `custom.css` and `custom.js` in the data folder, so you can also edit or mount those files.

Custom code runs on the links page only. The sign-in and settings pages never load it, so you can always get back in to fix a mistake.

CSS may load pictures and fonts from other sites over HTTPS. JavaScript can only talk to your own Slash-Links. It runs with the rights of whoever is signed in, so only add code you trust.

### Colors and sizes

These can be changed on `:root`:

| Name | What it is |
|---|---|
| `--accent`, `--on-accent` | Accent color, and text on top of it |
| `--background`, `--panel`, `--border` | Page, panels and lines |
| `--text`, `--muted` | Main and quieter text |
| `--font`, `--font-code` | Fonts |
| `--radius`, `--radius-panel` | Corner size of controls and panels |
| `--width` | Widest size of the page |

### Class names

| Class | Where |
|---|---|
| `.masthead`, `.brand`, `.brand-logo`, `.brand-name` | Top bar |
| `.nav-link`, `.theme-switch` | Top bar buttons |
| `.page-head`, `.lede` | Heading and the line below it |
| `.panel`, `.link-list`, `.search` | The list and its search bar |
| `.link-row`, `.link-name`, `.link-shortcut`, `.link-target`, `.link-actions` | One link |
| `.button`, `.button-primary`, `.button-danger` | Buttons |

Each row also has its shortcut in `data-alias`, so you can style a single link:

```css
.link-row[data-alias="photos"] .link-name { color: var(--accent); }
```

### JavaScript

The page sends `slash-links:rendered` each time the list is drawn:

```js
document.addEventListener('slash-links:rendered', event => {
  console.log(event.detail.links.length, 'links shown');
});
```
