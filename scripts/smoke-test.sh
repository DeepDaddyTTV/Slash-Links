#!/bin/sh
# Starts the built image and checks it from the outside. Usage: scripts/smoke-test.sh IMAGE
set -eu
name=slash-links-smoke
trap 'docker rm -f "$name" >/dev/null 2>&1 || true; docker volume rm "$name" >/dev/null 2>&1 || true' EXIT
run() { docker run -d --name "$name" -p 127.0.0.1:18787:8787 -v "$name:/data" -e BASE_URL=http://links.test "$1" >/dev/null; }
wait_healthy() {
  for _ in $(seq 60); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' "$name")" = healthy ] && return 0
    sleep 1
  done
  docker logs "$name"; echo "The container never became healthy"; exit 1
}
call() { curl -sS --resolve links.test:18787:127.0.0.1 -H 'Host: links.test' -H 'Origin: http://links.test' -H 'Content-Type: application/json' "$@"; }
expect() { [ "$1" = "$2" ] || { echo "Expected $2 but got $1: $3"; exit 1; }; }

run "$1"; wait_healthy
[ "$(docker exec "$name" id -u)" != 0 ] || { echo "The container runs as root"; exit 1; }
jar=$(mktemp)
password=$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')
base=http://links.test:18787
expect "$(call -c "$jar" -o /dev/null -w '%{http_code}' -d "{\"username\":\"owner\",\"password\":\"$password\"}" "$base/api/setup")" 201 "creating the account"
expect "$(call -b "$jar" -o /dev/null -w '%{http_code}' -d '{"name":"Photos","alias":"photos","target":"https://photos.example.net/"}' "$base/api/links")" 201 "adding a link"
docker rm -f "$name" >/dev/null
run "$1"; wait_healthy
expect "$(curl -sS -o /dev/null -w '%{http_code} %{redirect_url}' -H 'Host: go' http://127.0.0.1:18787/photos)" "302 https://photos.example.net/" "opening the link after the container was replaced"
expect "$(call -o /dev/null -w '%{http_code}' "$base/api/links")" 401 "reading the list without signing in"
hello='{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"smoke","version":"1"}}}'
echo "$hello" | docker run -i --rm "$1" node mcp/main.mjs | grep -q '"name":"slash-links"' || { echo "The MCP server in the image does not answer"; exit 1; }
echo "The image works."
