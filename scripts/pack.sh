#!/usr/bin/env bash
# 打包成松果可直接导入的 ZIP：dist/music3-<版本>.zip
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./plugin.json').version" 2>/dev/null || grep -o '"version"[^,]*' plugin.json | cut -d'"' -f4)
mkdir -p dist
OUT="dist/music3-${VERSION}.zip"
rm -f "$OUT"
zip -qr "$OUT" plugin.json index.js README.md LICENSE locales
echo "built $OUT"
unzip -l "$OUT" | tail -3
