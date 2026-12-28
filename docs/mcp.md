---
title: MCP server
---

# MCP server

The MCP server lets an agent help you with Slash-Links. MCP is a standard way for agents to use other programs, so this works with any app that supports it.

You can ask it to:

- write a Compose file for a new Slash-Links and walk you through the steps
- check why `go/` does not work on your computer
- add, change, delete, import and export links
- change the name, logo, theme, colors and other general settings
- write custom CSS and JavaScript for you

It runs on your own computer and talks only to your Slash-Links. You need [Node.js](https://nodejs.org) 24 or newer with Git, or Docker.

## Add it to your app

Most apps have a settings file with a list of MCP servers. Add this one:

```json
{
  "mcpServers": {
    "slash-links": {
      "command": "npx",
      "args": ["-y", "github:DeepDaddyTTV/Slash-Links"],
      "env": {
        "SLASH_LINKS_URL": "https://links.example.net",
        "SLASH_LINKS_TOKEN": "your access token"
      }
    }
  }
}
```

With Docker instead of Node.js:

```json
{
  "mcpServers": {
    "slash-links": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "-e", "SLASH_LINKS_URL", "-e", "SLASH_LINKS_TOKEN", "ghcr.io/deepdaddyttv/slash-links:latest", "node", "mcp/main.mjs"],
      "env": {
        "SLASH_LINKS_URL": "https://links.example.net",
        "SLASH_LINKS_TOKEN": "your access token"
      }
    }
  }
}
```

| Variable | What it sets |
|---|---|
| `SLASH_LINKS_URL` | Your manager address, the same as `BASE_URL`. Leave it out if you have not installed Slash-Links yet. |
| `SLASH_LINKS_TOKEN` | The access token. Leave it out if your copy has no sign-in. `SLASH_LINKS_TOKEN_FILE` reads it from a file. |

## Give it access

An agent does not get your password. It uses an access token that you make on the server:

```sh
echo "API_TOKEN=$(openssl rand -hex 32)" >> .env
```

Then add two lines under `environment` in your `compose.yaml` and run `docker compose up -d`:

```yaml
      API_TOKEN: "${API_TOKEN:?Set API_TOKEN in the .env file}"
      API_TOKEN_ACCESS: links
```

Copy the token from `.env` into the settings of your app. Do not paste it into a chat.

| `API_TOKEN_ACCESS` | What the agent may do |
|---|---|
| `links` | See, add, change and delete links |
| `admin` | Also import, export, and change the general settings, appearance, logo, custom CSS and custom JavaScript |

Custom JavaScript runs for everyone who opens the list, with their sign-in. A script could do anything that you can do there, so treat an `admin` token like your password and read a script before you agree to it.

To take the access away, remove `API_TOKEN` or change it, and start the container again. Use an `https` address outside your own network, because the token is sent with every request.

## What it cannot do

These stay with you, on the settings pages or in the Compose file:

- the account and its password
- who may sign in, and what needs a sign-in
- Find apps

It also does not start containers. It writes the Compose file, and you or your agent run it.

## Copies without a sign-in

With `AUTH_METHOD: external`, or `AUTH_REQUIRED: disabled_for_local` on your home network, Slash-Links gives everyone who reaches it full access. The MCP server then works without a token and can do everything in the `admin` row. If your proxy asks for its own sign-in, the MCP server cannot get past it.

You can still set `API_TOKEN` with `API_TOKEN_ACCESS: links` on such a copy, which limits this MCP server. It does not limit other programs that can reach Slash-Links.

## Keep control

Your app can ask you before each change. The tools say whether they only read, add something, or can overwrite something, so leave those questions on for the last kind. Before a big import, ask for an export first. A replaced logo is not kept, so save your own copy.
