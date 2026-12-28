---
title: Install
---

# Install

You need Docker with Compose, on a PC, a server or a 64-bit ARM device such as a Raspberry Pi.

## Start the container

Save this as `compose.yaml` and change `BASE_URL` to the address where you will open the link manager:

```yaml
services:
  slash-links:
    image: ghcr.io/deepdaddyttv/slash-links:latest
    container_name: slash-links
    restart: unless-stopped
    network_mode: bridge
    ports:
      - "8787:8787"
    environment:
      BASE_URL: https://links.example.net
      SHORT_HOST: go
    volumes:
      - slash-links:/data

volumes:
  slash-links:
```

Then start it:

```sh
docker compose up -d
```

`BASE_URL` must match what you type in the browser exactly, including `http` or `https` and any port. To try it on one computer first, use `http://localhost:8787`.

## Choose a version

| Image tag | What you get |
|---|---|
| `latest` or `stable` | The newest release. Use this unless you want to help test. |
| `1.0.0` | One exact release. It never changes. |
| `dev` | Work in progress from the `dev` branch. It can break, so back up your data folder first. |

## Why the network line is there

`network_mode: bridge` makes Slash-Links use the network that Docker already has. Without it, Docker creates a new network and picks an address range for it. That range can overlap your home network, and then other containers on the same machine can no longer reach your devices.

If you use a reverse proxy in Docker, join its network instead. See [Make go/ work](network.html#join-your-proxys-network).

## Create your account

Open the manager address. The first visit asks you to create an account. Do this right away, because until then anyone who can reach the page could do it.

You can also set the account in advance with `ADMIN_USERNAME` and `ADMIN_PASSWORD`. See [Settings](settings.html).

## Use a folder instead of a volume

The container runs as user 1000, so that user must be able to write to the folder:

```sh
mkdir -p ./data && sudo chown 1000:1000 ./data
```

Then use `./data:/data` in place of `slash-links:/data`. To use a different user, add a line such as `user: "1001:1001"` to the service and give that user the folder.

## Update

```sh
docker compose pull && docker compose up -d
```

Your links and settings are in `/data` and stay where they are.
