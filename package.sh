#!/bin/sh
# Builds dist/supabird_<version>.zip from a clean copy of the app files, so tests and live checks are not packaged.
# Usage: ./package.sh            compiled zip (installs on a server)
#        ./package.sh --no-compile   source zip (what the Marketplace asks for)
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
STAGE="$(mktemp -d)"
mkdir -p "$STAGE/app" "$HERE/dist"
cp "$HERE/app.json" "$HERE/icon.png" "$HERE/package.json" "$HERE/tsconfig.json" "$HERE/SupaBirdApp.ts" "$STAGE/app/"
cp -R "$HERE/src" "$STAGE/app/src"
ln -s "$HERE/node_modules" "$STAGE/app/node_modules"
(cd "$STAGE/app" && rc-apps package "$@")
cp "$STAGE/app/dist/"*.zip "$HERE/dist/"
rm -rf "$STAGE"
