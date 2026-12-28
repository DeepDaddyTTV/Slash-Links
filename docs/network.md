---
title: Make go/ work
---

# Make go/ work

Two things have to be true for `go/photos` to open: your devices must know where `go` is, and the request must reach the container on port 80.

## 1. Point the name at your server

Add a DNS entry for `go` with the address of the machine that receives the request. Do the same for the manager address if it does not have one yet.

- **AdGuard Home:** Filters, then DNS rewrites.
- **Pi-hole:** the local DNS records page.
- **Router:** many have a page for local host names.
- **One computer only:** add a line such as `192.168.1.10 go` to its hosts file.

Many devices add a search domain to short names, so a request for `go` may go out as `go.example.net`. If the plain name does not work, add an entry for that longer name too.

### Tailscale

In the admin console under DNS, add your own DNS server for your domain, and add the domain as a search domain. Then `go` becomes `go.example.net`, which your DNS server answers with the Tailscale address of your server.

## 2. Send port 80 to the container

Browsers open `http://go` on port 80. If nothing else uses that port, publish it with `80:8787`. Otherwise let your reverse proxy pass both names to the container.

### Join your proxy's network

If the proxy runs in Docker too, both containers must share a network. Remove the `network_mode: bridge` and `ports` lines, and join the network your proxy already uses. Replace `proxy` with its name, which `docker network ls` shows:

```yaml
services:
  slash-links:
    networks:
      - proxy

networks:
  proxy:
    external: true
```

`external: true` means Docker uses that network and does not create one.

If you would rather create a network, always give it a range that you have checked. It must not overlap your home network, your VPN or another Docker network. Tailscale uses `100.64.0.0/10`.

If the proxy runs outside Docker, keep both lines and send it to port 8787 of the machine.

### Traefik

```yaml
    labels:
      - traefik.enable=true
      - traefik.http.services.slash-links.loadbalancer.server.port=8787
      - traefik.http.routers.slash-links.rule=Host(`links.example.net`)
      - traefik.http.routers.slash-links.entrypoints=websecure
      - traefik.http.routers.slash-links.tls=true
      - traefik.http.routers.slash-links.service=slash-links
      - traefik.http.routers.slash-links-go.rule=Host(`go`)
      - traefik.http.routers.slash-links-go.entrypoints=web
      - traefik.http.routers.slash-links-go.service=slash-links
```

### Caddy

```
links.example.net {
  reverse_proxy slash-links:8787
}
http://go {
  reverse_proxy slash-links:8787
}
```

### Nginx

```nginx
server {
  listen 80;
  server_name go;
  location / {
    proxy_pass http://slash-links:8787;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }
}
```

Use the same `location` block in your HTTPS server for the manager address. The proxy must pass on the original host name, because that is how Slash-Links tells the two addresses apart. If your proxy sends all HTTP traffic to HTTPS, make an exception for `go`.

## 3. Tell Slash-Links about your proxy

Set `TRUSTED_PROXIES` to the address or network of your proxy, such as `172.18.0.0/16`. Slash-Links then sees the real address of each visitor, which it uses to slow down password guessing and to recognize local devices.

## If the browser searches instead

The first time, type `http://go/photos` or `go/photos/`. Most browsers remember that `go` is a site after that.
