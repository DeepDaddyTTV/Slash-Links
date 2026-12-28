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
- find the apps on your server and add the ones you pick
- write custom CSS and JavaScript for you

It runs on your own computer and talks only to your Slash-Links. You need [Node.js](https://nodejs.org) 24 or newer with Git, or Docker.

## Make an API key

An agent does not get your password. It uses an API key that you put in an env file. A copy [without a sign-in](#copies-without-a-sign-in) does not need one.

1. Open Settings, Sign-in, and find the API key card.
2. Choose what the key may do and create it.
3. Copy the two lines it shows into a file such as `slash-links.env`, on the computer with your agent.

You see the key once. Keep the file out of Git and out of chats. If the folder is in Git, add the file to `.gitignore` first.

### Set the key on the server instead

This suits a server that you set up with files only. Open the folder with your `compose.yaml` and make a key:

```sh
echo "API_KEY=$(openssl rand -hex 32)" >> .env
chmod 600 .env
```

Add one line to the service in `compose.yaml`, next to `image`, and run `docker compose up -d`:

```yaml
    env_file: .env
```

`API_KEY_ACCESS` in the same file sets what the key may do: `links`, which is the default, or `admin`. Then make `slash-links.env` on the computer with your agent, with your manager address and the same key:

```sh
SLASH_LINKS_URL=https://links.example.net
SLASH_LINKS_API_KEY=the key from the server
```

## Add it to your app

Most apps have a settings file with a list of MCP servers. Add this one, with the full path of your env file:

```json
{
  "mcpServers": {
    "slash-links": {
      "command": "npx",
      "args": ["-y", "github:DeepDaddyTTV/Slash-Links"],
      "env": { "SLASH_LINKS_ENV_FILE": "/home/you/slash-links.env" }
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
      "args": ["run", "-i", "--rm", "--env-file", "/home/you/slash-links.env", "ghcr.io/deepdaddyttv/slash-links:latest", "node", "mcp/main.mjs"]
    }
  }
}
```

| Variable | What it sets |
|---|---|
| `SLASH_LINKS_ENV_FILE` | Path of the env file that holds the two below. |
| `SLASH_LINKS_URL` | Your manager address, the same as `BASE_URL`. Leave it out if you have not installed Slash-Links yet. |
| `SLASH_LINKS_API_KEY` | The API key. In the env file, the name `API_KEY` works too. |

If the agent runs on the server itself, it can use the `.env` file from above. Add `SLASH_LINKS_URL` to it.

## Choose what it may do

| Access | What the agent may do |
|---|---|
| Links, or `API_KEY_ACCESS: links` | See, add, change and delete links |
| Links and settings, or `API_KEY_ACCESS: admin` | Also import, export, and find apps, and change the general settings, Find apps, appearance, logo, custom CSS and custom JavaScript |

Custom JavaScript runs for everyone who opens the list, with their sign-in. A script could do anything that you can do there, so treat a key that manages settings like your password and read a script before you agree to it.

To take the access away, remove or replace the key on the settings page. If the server sets it, change `API_KEY` there and start the container again. Use an `https` address outside your own network, because the key is sent with every request.

## What it cannot do

These stay with you, on the settings pages or in the Compose file:

- the account and its password
- who may sign in, and what needs a sign-in

It also does not start containers. It writes the Compose file, and you or your agent run it.

## Find apps

[Find apps](find-apps.html) has to be on. An agent then searches your server, or one other device that you name, and shows you what it found. It cannot search a whole network, and it can start up to five searches an hour, so it cannot go through a network address by address either.

It needs a Slash-Links that searches one device at a time. With an older version, the agent refuses to search.

## Copies without a sign-in

With `AUTH_METHOD: external`, or `AUTH_REQUIRED: disabled_for_local` on your home network, Slash-Links gives everyone who reaches it full access. The MCP server then works without a key and can do everything in the second row. If your proxy asks for its own sign-in, the MCP server cannot get past it.

You can still set `API_KEY` with `API_KEY_ACCESS: links` on such a copy, which limits this MCP server. It does not limit other programs that can reach Slash-Links.

## Keep control

Your app can ask you before each change. The tools say whether they only read, add something, or can overwrite something, so leave those questions on for the last kind. Before a big import, ask for an export first. A replaced logo is not kept, so save your own copy.
