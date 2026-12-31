#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${1:-8095}"
HTTPS_PORT="${2:-8443}"
HOST="${3:-0.0.0.0}"

echo "=========================================="
echo "  VIBRUN v1 — Minimalist Run Vibes PWA    "
echo "=========================================="
echo "Desktop HTTP:  http://127.0.0.1:${PORT}"
if command -v hostname >/dev/null 2>&1; then
  LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
  if [[ -n "${LAN_IP}" ]]; then
    echo "Mobile HTTPS:  https://${LAN_IP}:${HTTPS_PORT} (QR Install + GPS + Cam + BLE)"
  fi
fi
echo "Tip: Click 'Install' inside Vibrun to scan QR or install standalone on iOS/Android."
echo "------------------------------------------"

exec python3 "${SCRIPT_DIR}/server.py" --host "${HOST}" --port "${PORT}" --https-port "${HTTPS_PORT}"
