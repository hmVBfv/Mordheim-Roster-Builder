#!/usr/bin/env bash
# ops/bin/roster-rulebook against a real git repository in a temporary
# directory (git's insteadOf turns the GitHub address into it): what it
# installs, and that the old file stays whenever something is wrong. No root,
# no network. Locally: ops/test/rulebook.sh
set -euo pipefail

src=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failures=0
expect() { # expect <what> <command...>
  if "${@:2}"; then echo "ok   $1"; else echo "FAIL $1"; failures=$((failures + 1)); fi
}

data=$work/roster-data
mkdir -p "$work/dir" "$data/data" "$data/secrets" "$work/lib"
chmod 700 "$data/secrets"
touch "$data/data/.roster-volume"
cp "$src/lib/common.sh" "$src/lib/github_known_hosts" "$work/lib/"
REPO_URL=git@github.com:someone/mordheim-rulebook.git
conf() { # conf <repository address or nothing>
  cat >"$work/roster.conf" <<EOF
ROSTER_USER=$(id -un)
ROSTER_DIR=$work/dir
ROSTER_DATA=$data
ROSTER_IMAGE=localtest/roster
ROSTER_RULEBOOK_REPO=$1
EOF
}

# the "GitHub" repository
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.org GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.org
git init -q -b master "$work/origin"
publish() { # publish: commits what lies in the origin directory
  git -C "$work/origin" add -A
  git -C "$work/origin" commit -q -m change
}
book() { printf '{"//":"test","ENTRIES":[{"id":"%s","term":"%s","blocks":[]}]}\n' "$1" "$1" >"$work/origin/rulebook.json"; }
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0="url.file://$work/origin.insteadOf" GIT_CONFIG_VALUE_0=$REPO_URL
export ROSTER_CONF=$work/roster.conf ROSTER_LIB=$work/lib

# shellcheck disable=SC2120 # the argument comes through expect
run() { "$src/bin/roster-rulebook" "$@" >"$work/out" 2>"$work/err"; }
code() { local c=0; run "" || c=$?; echo "$c"; }
target=$data/data/rulebook.json
has() { grep -q "\"id\":\"$1\"" "$target"; }
nothing_left() { [ -z "$(find "$data/data" -name '.rulebook.*')" ]; }

conf ""
expect "without a repository in site.env it refuses" test "$(code)" = 1
expect "  and names the setting" grep -q ROSTER_RULEBOOK_REPO "$work/err"
conf https://github.com/someone/mordheim-rulebook
expect "only an SSH address of GitHub is taken" test "$(code)" = 1

conf "$REPO_URL"
book first
publish
expect "without a key it refuses" test "$(code)" = 1
expect "  and says how to make one" grep -q 'roster-rulebook --setup' "$work/err"
expect "--setup makes the key" run --setup
key=$data/secrets/rulebook_key
expect "only its owner reads it" test "$(stat -c %a "$key")" = 600
expect "it shows the public key" grep -qF "$(cut -d' ' -f1,2 "$key.pub")" "$work/out"
expect "and where to put it" grep -q 'https://github.com/someone/mordheim-rulebook/settings/keys/new' "$work/out"
before=$(cat "$key")
rm "$key.pub"
expect "--setup again" run --setup
expect "keeps the key" test "$(cat "$key")" = "$before"
expect "and shows its public half again" grep -q '^ssh-ed25519 ' "$work/out"

expect "it fetches the rulebook" run
expect "into the server's data folder" has first
expect "readable as the server needs it" test "$(stat -c %a "$target")" = 640
expect "it says how many entries" grep -q '1 entries' "$work/err"
expect "no temporary file is left" nothing_left
stamp=$(stat -c %y "$target")
expect "a second run" run
expect "leaves an unchanged file alone" test "$(stat -c %y "$target")" = "$stamp"
book second
publish
expect "a new version" run
expect "replaces the old one" has second

printf 'not json' >"$work/origin/rulebook.json"
publish
expect "a broken file is refused" test "$(code)" = 1
expect "  the old one stays" has second
printf '{"ENTRIES":[]}' >"$work/origin/rulebook.json"
publish
expect "an empty one too" test "$(code)" = 1
expect "  the old one stays" has second
rm "$work/origin/rulebook.json"
ln -s /etc/hostname "$work/origin/rulebook.json"
publish
expect "a symlink in the repository is refused" test "$(code)" = 1
expect "  the old one stays" has second
rm "$work/origin/rulebook.json"
publish
expect "a repository without the file" test "$(code)" = 1
expect "  the old one stays" has second
expect "no temporary file is left" nothing_left

book third
publish
mv "$work/origin" "$work/away"
expect "an unreachable repository" test "$(code)" = 1
expect "  the old one stays" has second
mv "$work/away" "$work/origin"

# the data folder is the app container's too: a link planted there is replaced, not written through
echo untouched >"$work/elsewhere"
ln -sf "$work/elsewhere" "$target"
expect "over a planted symlink" run
expect "the link is replaced by the file" test ! -L "$target"
expect "  which is the new one" has third
expect "  and what it pointed at is untouched" test "$(cat "$work/elsewhere")" = untouched

mv "$data/data/.roster-volume" "$work/marker"
expect "without the SSD's marker nothing happens" test "$(code)" = 1

if [ "$failures" -gt 0 ]; then
  echo "$failures check(s) failed"
  exit 1
fi
echo "roster-rulebook: all checks passed"
