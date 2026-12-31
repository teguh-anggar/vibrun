#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="${APP_DIR}/www"

rm -rf "${OUT_DIR}"
mkdir -p "${OUT_DIR}"

cp "${APP_DIR}/index.html" "${OUT_DIR}/"
cp "${APP_DIR}/styles.css" "${OUT_DIR}/"
cp "${APP_DIR}/manifest.webmanifest" "${OUT_DIR}/"
cp "${APP_DIR}/sw.js" "${OUT_DIR}/"
cp -R "${APP_DIR}/icons" "${OUT_DIR}/icons"
cp -R "${APP_DIR}/js" "${OUT_DIR}/js"
touch "${OUT_DIR}/.nojekyll"

echo "Prepared static mobile PWA bundle at: ${OUT_DIR}"
ls -la "${OUT_DIR}"
