#!/bin/sh
# Serves a patched production build for the perf tools. Copies HEAD to a scratch folder under
# verify-evidence/perf/, applies the lever toggles there, builds, then runs vite preview on the
# app port and wrangler dev on the room port (both from scripts/perf/env.mjs). Ctrl-C stops both.
#   LEVERS=diff  apply levers.patch instead of patch.mjs and patch2.mjs.
# Measures what is committed: commit or stash first.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
out="$repo/verify-evidence/perf"
scratch="$out/scratch"
set -- $(node "$here/env.mjs")
app=$1
room=$2

rm -rf "$scratch" "$out/dist"
mkdir -p "$scratch"
git -C "$repo" archive HEAD | tar -x -C "$scratch"
ln -s "$repo/node_modules" "$scratch/node_modules"
if [ "${LEVERS:-mjs}" = diff ]; then
  # patch, not git apply: inside the repo git apply resolves paths against the working tree.
  patch -s -p1 -d "$scratch" < "$here/levers.patch"
else
  node "$here/patch.mjs" "$scratch"
  node "$here/patch2.mjs" "$scratch"
fi
(cd "$scratch" && VITE_ROOM_HOST="127.0.0.1:$room" npx vite build --outDir "$out/dist" --emptyOutDir > "$out/build.log" 2>&1)

# Both read no input: wrangler dev otherwise watches stdin for its hotkeys and stops when the launching shell goes.
trap 'kill 0' INT TERM EXIT
(cd "$scratch" && WRANGLER_SEND_METRICS=false npx wrangler dev --ip 127.0.0.1 --port "$room" --inspector-port 0 --persist-to "$out/wrangler-state" < /dev/null > "$out/room.log" 2>&1) &
(cd "$scratch" && npx vite preview --outDir "$out/dist" --host 127.0.0.1 --port "$app" --strictPort < /dev/null > "$out/preview.log" 2>&1) &
echo "perf stack: app http://127.0.0.1:$app/ room 127.0.0.1:$room, logs in $out"
wait
