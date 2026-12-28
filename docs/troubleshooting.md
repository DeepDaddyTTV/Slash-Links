---
title: Troubleshooting
---

# Troubleshooting

| What you see | What to do |
|---|---|
| The container stops with "Configuration problem" | The line after it names the variable to fix. |
| "The data folder is not writable" | Give the folder to user 1000. See [Install](install.html). |
| "Slash-Links does not answer to this address" | The address in your browser does not match `BASE_URL` or `SHORT_HOST`, or your proxy does not pass on the original host name. |
| "Open this page at ... to make changes" | `BASE_URL` differs from the address you are using. Check `http` or `https` and the port. |
| You sign in and land on the sign-in page again | `BASE_URL` starts with `https` but you opened the page over `http`. |
| `go/photos` opens a web search | Type `http://go/photos` once. See [Make go/ work](network.html). |
| `http://go` does not load | Your device does not know the name `go`, or port 80 does not reach the container. |
| Other containers cannot reach your devices after you add a project | Docker may have given a new network the same addresses as your home network. Look for it with `docker network inspect`, then use the network line from [Install](install.html#why-the-network-line-is-there) or set a range yourself. |
| The provider "could not be reached" | The container itself must be able to open the issuer address. Check its DNS and that the certificate is trusted. |
| "The provider did not complete the sign-in" | Check the client secret and the redirect address. The container log has the details. |
| The container is marked unhealthy | `links.json` is damaged. The log says what is wrong. Fix the file or restore a backup. |

See the log with:

```sh
docker logs slash-links
```
