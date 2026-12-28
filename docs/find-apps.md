---
title: Find apps
---

# Find apps

Slash-Links can search your network for apps, so you can pick them from a list instead of typing each address. It is off until you turn it on.

## Turn it on

1. Open Settings, Find apps.
2. Turn on Find apps.
3. Enter the addresses to search, connect your reverse proxy, or do both.
4. Save. **Add link** on the Links page now opens a menu with **Find apps**.

Tick the apps you want, change the name or shortcut if you like, and add them. They become ordinary links.

## Search by address

Slash-Links tries each address you list on the usual app ports, and reads the title of the page that answers.

- Use private addresses, such as `10.0.0.0/24`, up to 1,024 in total. Only IPv4 works.
- For Tailscale, enter each device's address, such as `100.101.102.103`. Its whole range is too large to search. The machine that runs the container must pass its traffic on to Tailscale.
- To check other ports, list up to 50.

It first tries ports 80, 443 and 8080 at each address in a range, a few at a time, so the search does not slow down your network. Addresses that react are then checked on all ports. A range of 254 addresses takes a minute or two. If a device is missed, enter its address by itself, such as `10.0.0.0/24, 10.0.0.7`, and it is always checked on every port.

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

If your proxy handles the sign-in, or local devices skip it, Slash-Links treats those visitors as admins. They can then search too. To keep them from choosing what is searched, these settings can only be made where the container is set up:

```yaml
    environment:
      AUTH_METHOD: external
      DISCOVERY: "true"
      DISCOVERY_RANGES: 10.0.0.0/24
```

Set `AUTH_METHOD` there too, so nobody can change it on the settings page.

## If nothing is found

- **The container's network covers your home network.** Docker may have given them the same addresses. Use the network line from [Install](install.html#why-the-network-line-is-there), or give the network a range of its own.
- **The device ignores the ports that are tried first.** Enter its address by itself as well.
- **The app uses another port.** Add it under Ports to check.
- **The app only answers to its name.** Connect Traefik, or add the link yourself.
