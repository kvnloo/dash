#!/usr/bin/env bash
set -euo pipefail
cd "$HOME/tmp/t_28eddf93-dash"
export PATH="$HOME/.bun/bin:$PATH" TMPDIR="$HOME/tmp"
label=$1
out="$HOME/tmp/t_28eddf93-$label"
mkdir -p "$out/tmp"
(cd app && CI=1 EXPO_PUBLIC_DEBUG=0 EXPO_PUBLIC_DEBUG_AUTONAV=0 EXPO_PUBLIC_DASH_VOICE_FAKE=1 bun node_modules/expo/bin/cli export --platform web --max-workers 1 --output-dir "$out/web") > "$out/export.log" 2>&1 || { tail -40 "$out/export.log"; exit 1; }
git rev-parse HEAD
expression='live orb displays scoped'
port=$((55200 + RANDOM % 5000))
[[ -z $(ss -H -ltn "sport = :$port") ]]
python3 e2e/mbp-army/serve.py "$out/web" "$port" >"$out/serve.log" 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
export ARMY_WEB="http://127.0.0.1:$port" ARMY_TMP="$out/tmp" ARMY_OUTPUT="$out/shots" ARMY_JSON="$out/results.json" ARMY_BRIDGE_ROOT="$PWD" ARMY_BUN="$HOME/.bun/bin/bun"
for _ in $(seq 1 40); do curl -fs "$ARMY_WEB/" >"$out/index.html" && break; kill -0 "$server"; sleep .25; done
bundle=$(basename "$out"/web/_expo/static/js/web/App-*.js)
curl -fs "$ARMY_WEB/_expo/static/js/web/$bundle" -o "$out/served.js"
if [[ $label == red* ]]; then
  grep -Fq dashVoiceLanesReceive "$out/served.js"
  ! grep -Fq jarvis-orb "$out/served.js" || exit 3
else
  grep -Fq jarvis-orb "$out/served.js"
fi
printf 'Verified served bundle %s (%s)\n' "$bundle" "$label"
set +e
node node_modules/playwright/cli.js test -c lanes-proof.config.ts fast-lane.spec.ts -g "$expression" 2>&1 | tee "$out/army.log"
rc=${PIPESTATUS[0]}
exit "$rc"
