#!/bin/sh
# Searches one device on a small made-up Docker network with the built image. Usage: scripts/find-apps-test.sh IMAGE
set -eu
name=slash-links-find
clean() { docker rm -f "$name" "$name-app" "$name-traefik" >/dev/null 2>&1 || true; docker network rm "$name" >/dev/null 2>&1 || true; }
trap clean EXIT
clean
docker network create --subnet 10.254.77.0/24 "$name" >/dev/null
page='require("http").createServer((q, s) => { s.setHeader("content-type", "text/html"); s.end("<title>Sample books</title>"); }).listen(8096)'
routes='require("http").createServer((q, s) => s.end(q.url.startsWith("/api/http/routers") ? JSON.stringify([{ rule: "Host(`files.example.net`)", service: "files", provider: "file", tls: {} }]) : "[]")).listen(8181)'
docker run -d --name "$name-app" --network "$name" --ip 10.254.77.20 "$1" node -e "$page" >/dev/null
docker run -d --name "$name-traefik" --network "$name" --ip 10.254.77.21 "$1" node -e "$routes" >/dev/null
docker run -d --name "$name" --network "$name" -p 127.0.0.1:18788:8787 -e BASE_URL=http://links.test -e AUTH_METHOD=external \
  -e DISCOVERY=true -e DISCOVERY_HOST=10.254.77.20 -e DISCOVERY_PROXY=traefik -e DISCOVERY_PROXY_URL=http://10.254.77.21:8181 "$1" >/dev/null
call() { curl -sS -H 'Host: links.test' -H 'Origin: http://links.test' "$@" http://127.0.0.1:18788/api/discovery; }
for _ in $(seq 30); do curl -fsS -o /dev/null http://127.0.0.1:18788/healthz 2>/dev/null && break; sleep 1; done
started=$(date +%s)
call -X POST -H 'Content-Type: application/json' -d '{}' >/dev/null
for _ in $(seq 120); do state=$(call); case "$state" in *'"running":false'*) break;; esac; sleep 1; done
echo "The search took $(($(date +%s) - started)) seconds."
for part in '"running":false' '"checked":20' 'http://10.254.77.20:8096' '"name":"Sample books"' 'https://files.example.net' '"problems":[]'; do
  case "$state" in *"$part"*) ;; *) echo "Missing $part in: $state"; docker logs "$name"; exit 1;; esac
done
echo "Finding apps works."
