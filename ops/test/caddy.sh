#!/usr/bin/env bash
# Caddy as compose.yaml runs it: hardened (read-only, no capabilities but
# NET_BIND_SERVICE, no-new-privileges, its directories root's) it still
# starts and answers on 443, sends the headers of docs/security.md, and keeps
# a Content-Security-Policy the app set itself (security review OPS-4,
# OPS-5), and passes the live stream (ADR 0020) on as it is written instead of
# holding it back or compressing it. The Caddyfile is install.sh's, with a
# local certificate instead of Let's Encrypt and a stand-in for the app on
# 127.0.0.1:18080 (the stream's stand-in on 18081). It also imports a site
# from caddy-sites, which must be served and mounted read-only.
# Needs docker with the compose plugin, root (the directories), 127.0.0.1:443
# free. The test's Caddy binds to 127.0.0.1 only (default_bind): a GitHub
# runner has its own proxy on 127.0.0.2:443, which a bind to all addresses hits.
# Run by CI: sudo ops/test/caddy.sh
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "run with sudo" >&2; exit 1; }
src=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
data=$work/roster
failures=0
expect() { # expect <what> <command...>
  if "${@:2}"; then
    echo "ok   $1"
  else
    echo "FAIL $1"
    [ -z "${GITHUB_ACTIONS:-}" ] || echo "::error title=caddy.sh::$1"
    failures=$((failures + 1))
  fi
}
compose() { docker compose --project-directory "$work/r" -f "$work/r/compose.yaml" "$@"; }
sse_pid=
cleanup() {
  [ -z "$sse_pid" ] || kill "$sse_pid" 2>/dev/null || true
  compose down >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

printf 'ROSTER_HOST=roster.test\nROSTER_MOUNT=%s\nROSTER_DATA=%s\n' "$work" "$data" >"$work/site.env"
"$src/install.sh" --render "$work/r" --site "$work/site.env" >/dev/null

# the same Caddyfile, but a local certificate, 127.0.0.1 only and the stand-in behind it
awk '
  /^\tadmin off$/ { print; print "\tskip_install_trust"; print "\tdefault_bind 127.0.0.1"; next }
  /^\ttls \{$/ { print "\ttls internal"; skip = 1; next }
  skip && /^\t\}$/ { skip = 0; next }
  skip { next }
  { sub(/reverse_proxy 127\.0\.0\.1:3000/, "reverse_proxy 127.0.0.1:18080"); print }
' "$work/r/Caddyfile" >"$work/Caddyfile"
cat >>"$work/Caddyfile" <<'EOF'

# any host: reverse_proxy passes the visitor's Host (roster.test) on
http://:18080 {
	handle /api/v1/events {
		reverse_proxy 127.0.0.1:18081
	}
	handle /picture {
		header Content-Security-Policy "default-src 'none'; img-src 'self'; sandbox"
		respond "picture"
	}
	respond "page"
}
EOF
mv "$work/Caddyfile" "$work/r/Caddyfile"
if ! grep -q 'tls internal' "$work/r/Caddyfile" || ! grep -q 'default_bind 127.0.0.1' "$work/r/Caddyfile" || ! grep -q 'reverse_proxy 127.0.0.1:18080' "$work/r/Caddyfile"; then
  echo "could not adapt the Caddyfile" >&2
  exit 1
fi

# the stream as the app sends it (server/src/routes-live.ts): a first line at once, the next one four seconds later
cat >"$work/sse.py" <<'EOF'
import http.server, time

class Stream(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream; charset=utf-8')
        self.send_header('Cache-Control', 'no-store, no-transform')
        self.end_headers()
        self.wfile.write(b': connected\n\n')
        self.wfile.flush()
        time.sleep(4)
        self.wfile.write(b'event: ping\ndata: 0\n\n')
        self.wfile.flush()

    def log_message(self, *args):
        pass

http.server.ThreadingHTTPServer(('127.0.0.1', 18081), Stream).serve_forever()
EOF
python3 "$work/sse.py" &
sse_pid=$!

# as install.sh leaves them: Caddy's directories root's, 700
install -d -m 750 "$data"
for d in "$data/caddy" "$data/caddy/data" "$data/caddy/config"; do install -d -o root -g root -m 700 "$d"; done
touch "$data/app.env"
# a site of another service, as a file in caddy-sites (owned by someone else, readable by all)
install -d -m 755 "$work/caddy-sites"
printf 'http://:18082 {\n\trespond "another service"\n}\n' >"$work/caddy-sites/other.caddy"
chown 1000:1000 "$work/caddy-sites/other.caddy" && chmod 644 "$work/caddy-sites/other.caddy"
compose up -d --no-deps caddy >/dev/null

# straight to the local Caddy, past any proxy of the machine
get() { curl -sk --noproxy '*' -m 5 --resolve roster.test:443:127.0.0.1 -D "$work/headers" -o "$work/body" "https://roster.test$1"; }
for _ in $(seq 1 30); do get / && break; sleep 1; done
expect "Caddy answers on 443 with its hardening" grep -qx page "$work/body"
expect "  and the headers of docs/security.md" grep -qi '^strict-transport-security: max-age=31536000' "$work/headers"
expect "  its CSP where the app sets none" grep -qi "^content-security-policy: default-src 'self'; script-src 'self'" "$work/headers"
expect "  no Server header" sh -c "! grep -qi '^server:' '$work/headers'"
expect "  and asks search engines to leave it out" grep -qi '^x-robots-tag: noindex, nofollow' "$work/headers"
get /picture || true
expect "the app's own CSP stays (sandbox)" grep -qi "^content-security-policy: default-src 'none'; img-src 'self'; sandbox" "$work/headers"
expect "  and is the only one" test "$(grep -ci '^content-security-policy:' "$work/headers")" = 1
docker inspect -f '{{.HostConfig.ReadonlyRootfs}} {{.HostConfig.CapDrop}} {{.HostConfig.CapAdd}} {{.HostConfig.SecurityOpt}}' roster-caddy >"$work/inspect"
expect "read-only, only NET_BIND_SERVICE, no-new-privileges" grep -Eqx 'true \[(CAP_)?ALL\] \[(CAP_)?NET_BIND_SERVICE\] \[no-new-privileges:true\]' "$work/inspect"
expect "a site from caddy-sites is served as well" sh -c "curl -s --noproxy '*' -m 5 http://127.0.0.1:18082/ | grep -qx 'another service'"
docker inspect -f '{{range .Mounts}}{{if eq .Destination "/etc/caddy/sites"}}{{.RW}}{{end}}{{end}}' roster-caddy >"$work/sites-rw"
expect "  and caddy-sites is mounted read-only" grep -qx false "$work/sites-rw"
expect "what Caddy wrote is root's" test -z "$(find "$data/caddy" ! -user root -print -quit)"
expect "  and it wrote its certificate" test -n "$(find "$data/caddy/data" -name '*.crt' -print -quit)"

# the stream: the first line must be out while the second is still four seconds away, and nothing may be compressed
curl -sk -N --noproxy '*' -m 10 -H 'Accept-Encoding: gzip, zstd' --resolve roster.test:443:127.0.0.1 -D "$work/sse-headers" -o "$work/sse-body" https://roster.test/api/v1/events &
curl_pid=$!
sleep 2
expect "the stream's first line arrives at once, not with the last" sh -c "grep -q ': connected' '$work/sse-body' && ! grep -q ping '$work/sse-body'"
wait "$curl_pid" || true
expect "  and the next one follows" grep -q 'event: ping' "$work/sse-body"
expect "  as an event stream" grep -qi '^content-type: text/event-stream' "$work/sse-headers"
expect "  not compressed" sh -c "! grep -qi '^content-encoding:' '$work/sse-headers'"
expect "  and with the app's no-transform" grep -qi '^cache-control: no-store, no-transform' "$work/sse-headers"

if [ "$failures" -gt 0 ]; then
  echo "$failures check(s) failed"
  [ -z "${GITHUB_ACTIONS:-}" ] || echo "::error title=caddy.sh log::$(compose logs caddy 2>&1 | tail -n 8 | tr '\n' ' ' | cut -c1-900)"
  compose logs caddy | tail -n 30 || true
  # twice on 24.12.2026 Caddy could not start because 443 was taken on the runner: say by whom
  holder=$(ss -Hltnp 'sport = :443' 2>&1 || true)
  echo "listening on 443: ${holder:-nothing now}"
  [ -z "${GITHUB_ACTIONS:-}" ] || echo "::error title=caddy.sh port 443::$(echo "${holder:-nothing now}" | tr '\n' ' ' | cut -c1-900)"
  exit 1
fi
echo "Caddy: all checks passed"
