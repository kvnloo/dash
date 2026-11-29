#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
rev=$(sed -n 's/^export const KIT_REV = "\([0-9a-f]\{40\}\)";$/\1/p' app/scripts/lanes-kit/build.mjs)
[ -n "$rev" ] || { echo 'No lanes-kit revision' >&2; exit 1; }
upstream=https://github.com/kvnloo/lanes-kit.git
kit_default=${RUNNER_TEMP:-${TMPDIR:-/tmp}}/lanes-kit-$rev
case ${1:-} in
  --prepare)
    kit=${2:-$kit_default}
    git init --quiet "$kit"
    git -C "$kit" fetch --quiet --no-tags --depth=1 "$upstream" "$rev"
    git -C "$kit" checkout --quiet --detach "$rev"
    npm ci --prefix app/scripts/lanes-kit --no-audit --no-fund
    ;;
  --freshness)
    # A released v0.2.0 is preferred to main (including annotated tags).
    refs=$(git ls-remote --exit-code "${2:-$upstream}" refs/heads/main refs/tags/v0.2.0 'refs/tags/v0.2.0^{}' refs/pull/1/head)
    preferred=$(printf '%s\n' "$refs" | awk '$2=="refs/tags/v0.2.0^{}"{peeled=$1} $2=="refs/tags/v0.2.0"{tag=$1} $2=="refs/heads/main"{head=$1} END{print (peeled ? peeled : tag ? tag : head)}')
    # Explicit temporary exception for the reviewed phone layout. Still detect a changed PR head
    # or a newer release; revisit this pin when the upstream phone layout lands.
    if [ "$rev" = efa3b6c31a0df8263a8cc4f3301440074c1bac69 ] && [ "$preferred" = c2c5bd4099a8b4d344eb7a42eda6f043b747a403 ]; then
      preferred=$(printf '%s\n' "$refs" | awk '$2=="refs/pull/1/head" {print $1}')
    fi
    printf 'lanes-kit pinned %s, preferred upstream %s\n' "$rev" "$preferred"
    [ "$rev" = "$preferred" ]
    ;;
  --*) echo "Unknown option: $1" >&2; exit 2 ;;
  *) node app/scripts/lanes-kit/build.mjs --kit "${1:-$kit_default}" --check ;;
esac
