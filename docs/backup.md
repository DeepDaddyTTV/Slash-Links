---
title: Backup and import
---

# Backup and import

## What to back up

Everything is in the data folder:

| File | What it holds |
|---|---|
| `links.json` | Your links |
| `settings.json` | Settings, including the OAuth client secret |
| `account.json` | The username and a hash of the password |
| `api-key.json` | A hash of the API key, if you made one on the settings page |
| `sessions.json` | Who is signed in. Safe to leave out. |
| `custom.css`, `custom.js`, `logo.png` or `logo.svg` | Your styling |

Keep backups private, because `settings.json` can hold a secret.

## Export and import links

Under Settings, General, "Export links" saves a file with all your links. "Import links" reads that file, or a plain list like this:

```json
[
  { "name": "Photos", "alias": "photos", "target": "https://photos.example.net/" }
]
```

Before anything changes, you see how many links are new, which ones already exist and which cannot be imported. You can then add only the new ones, or also replace the existing ones.
