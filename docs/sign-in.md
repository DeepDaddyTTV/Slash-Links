---
title: Sign-in
---

# Sign-in

## Username and password

This is the default. The account is created on the first visit, and you can change it under Settings, Sign-in. After 10 wrong passwords from one address, that address has to wait 15 minutes.

**Forgot the password?** Stop the container, delete `account.json` from the data folder and start it again. The next visit asks for a new account. Your links and settings stay.

## OAuth

Slash-Links works with providers that support OpenID Connect, such as Authentik, Authelia, Keycloak, Pocket ID and Google. GitHub does not support it for signing in to other apps.

1. Create an application at your provider. Choose a confidential client with the authorization code flow.
2. Enter this redirect address there, with your own manager address: `https://links.example.net/auth/callback`
3. In Slash-Links, open Settings, Sign-in and choose "Username and password, plus OAuth".
4. Fill in the issuer address, client ID and client secret.

| Provider | Issuer address looks like |
|---|---|
| Authentik | `https://auth.example.net/application/o/slash-links/` |
| Authelia | `https://auth.example.net` |
| Keycloak | `https://auth.example.net/realms/home` |
| Pocket ID | `https://id.example.net` |
| Google | `https://accounts.google.com` |

### Who may sign in

- **Allowed groups** and **allowed email addresses** limit who gets in. Someone who matches either one may sign in. An email address only counts if the provider marks it as verified.
- With both empty, everyone your provider accepts can sign in and edit links. With Google that is anyone with a Google account, so always fill in the email addresses there.
- **Admin group:** these people can also change settings. Without it, only the local account can.

If your provider does not send groups, add its groups scope under Scopes, often `openid profile email groups`.

### OAuth only

If OAuth is set with container variables, including `OIDC_ADMIN_GROUP`, before the first start, no local account is created and the sign-in page only shows the OAuth button.

## Handled by my proxy

Set `AUTH_METHOD: external` if your reverse proxy already asks people to sign in. Slash-Links then lets everyone in as an admin. Make sure the container cannot be reached around the proxy: do not publish its port, and put it on a network that only the proxy shares.

[Find apps](find-apps.html#copies-without-a-sign-in) can then only be set up with container variables.

## Skip the sign-in at home

`AUTH_REQUIRED: disabled_for_local` lets devices with a private network address in without signing in. They get full access, including the settings.

If you use a reverse proxy, set `TRUSTED_PROXIES` as well. Without it, Slash-Links cannot tell who is behind the proxy and asks everyone who comes through it to sign in. On Docker Desktop, visitors from outside can look like local ones, so leave this off there.

## API key for programs

An API key lets a program such as the [MCP server](mcp.html) use Slash-Links without your password. Create one under Settings, Sign-in, or set `API_KEY` on the container. If you do both, only the one on the container works. See [what a key may do](api.html#api-key).

You see a new key once. After that, Slash-Links only keeps a hash of it. Replacing or removing the key takes effect right away. Changing your password does not change the key.

On a copy [without a sign-in](#handled-by-my-proxy), only the container can set a key. Otherwise a visitor could make one that still works after you turn a sign-in on.

## Shortcuts without a sign-in

By default anyone who can reach the short address can follow a shortcut, even without an account. A person could guess a name and see where it points. Turn on "Following a shortcut" under "What needs a sign-in" to change that.
