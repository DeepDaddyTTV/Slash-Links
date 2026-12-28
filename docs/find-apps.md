---
title: Find apps
---

# Find apps

Slash-Links can search your server for apps, so you can pick them from a list instead of typing each address. It is off until you turn it on.

## Turn it on

1. Open Settings, Find apps.
2. Turn on Find apps.
3. Enter the address of your server, connect your reverse proxy, or do both.
4. Save. **Add link** on the Links page now opens a menu with **Find apps**.

Tick the apps you want, change the name or shortcut if you like, and add them. They become ordinary links.

## Search a device

Every search starts with your server. To search another computer on the same network, enter its address before you choose **Search**. Slash-Links tries the usual app ports on that one device and reads the title of each page that answers.

- A container cannot see the address of the machine it runs on, so you enter it once in the settings. If you open Slash-Links by IP address, that address is used until you do.
- The other device must be on the same network, which means the first three numbers of its address match your server's. With `10.0.0.2` as the server, you can search `10.0.0.1` to `10.0.0.254`. Only private and Tailscale IPv4 addresses work.
- To check other ports, list up to 50 in the settings.

It searches one device at a time on purpose. Trying every address on a network can briefly cut off other containers, especially with Docker Desktop.

It only opens the front page of each app and never signs in. Some security tools report this as a port scan.

## Read names from Traefik

An address search cannot find names such as `books.example.net`. Traefik already has that list, so Slash-Links can ask for it.

1. Turn on Traefik's [API](https://doc.traefik.io/traefik/operations/api/). It shows Traefik's whole setup, so protect it with a password and keep it off the internet.
2. In Slash-Links, choose Traefik and enter the address of the API, such as `http://10.0.0.2:8080`. Container names such as `traefik` do not work with the setup on the [Install](install.html) page, so use an address.
3. Choose **Test connection**.

Slash-Links reads the routes and the addresses behind them, and changes nothing. An app found both ways is listed once, by its name. Rules that match a pattern instead of a full name are left out. Links use the normal web ports, so change the address if your Traefik uses others.

## Who can search

Only admins can search or see the results, even if everyone can see the links. A search starts when an admin asks for it, and the results are gone when the container restarts.

### Copies without a sign-in

If your proxy handles the sign-in, or local devices skip it, Slash-Links treats those visitors as admins. They can then search your server, or any single device on the same network, and see which apps answer. They cannot search other networks, because the settings can only be made where the container is set up:

```yaml
    environment:
      AUTH_METHOD: external
      DISCOVERY: "true"
      DISCOVERY_HOST: 10.0.0.2
```

Set `AUTH_METHOD` there too, so nobody can change it on the settings page.

## If nothing is found

- **The container's network covers your home network.** Docker may have given them the same addresses. Use the network line from [Install](install.html#why-the-network-line-is-there), or give the network a range of its own.
- **The app uses another port.** Add it under Ports to check.
- **The app only answers to its name.** Connect Traefik, or add the link yourself.
