#!/bin/sh
# Installs compose.yaml as a user would and checks that it adds no Docker network. Usage: scripts/compose-test.sh IMAGE
set -eu
folder=$(mktemp -d)
sed "s|image: .*|image: $1|" compose.yaml > "$folder/compose.yaml"
compose() { docker compose -p slash-links-compose-test -f "$folder/compose.yaml" "$@"; }
trap 'compose down -v >/dev/null 2>&1 || true; rm -rf "$folder"' EXIT
fail() { echo "$1"; compose logs; exit 1; }

before=$(docker network ls -q --no-trunc | sort)
compose up -d --wait --wait-timeout 60 || fail "The container never became healthy"
after=$(docker network ls -q --no-trunc | sort)
[ "$before" = "$after" ] || { docker network ls; fail "Installing created a Docker network"; }
used=$(docker inspect -f '{{range $name, $_ := .NetworkSettings.Networks}}{{$name}} {{end}}' slash-links)
[ "$used" = "bridge " ] || fail "The container uses another network: $used"
answer=$(curl -sS -o /dev/null -w '%{http_code} %{redirect_url}' -H 'Host: go' http://127.0.0.1:8787/go)
[ "$answer" = "302 https://links.example.net/" ] || fail "The published port gave: $answer"

# The files that the MCP server writes must be valid too, with and without a proxy network.
for options in '{}' '{proxyNetwork:"proxy",apiKey:"links",variables:{APP_NAME:"A $b"}}'; do
  docker run --rm "$1" node --input-type=module -e "import { prepareInstall } from './mcp/install.mjs'; process.stdout.write(prepareInstall({ address: 'https://links.example.net', ...$options }).compose)" > "$folder/prepared.yaml"
  echo 'API_KEY=test' > "$folder/.env"
  docker compose -f "$folder/prepared.yaml" config -q || { cat "$folder/prepared.yaml"; exit 1; }
done
echo "The Compose file works and creates no network."
