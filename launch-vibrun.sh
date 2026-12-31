#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${1:-8095}"
HOST="${2:-0.0.0.0}"

echo "========================================="
echo "  VIBRUN v1 — Minimalist Run Vibes PWA   "
echo "========================================="
echo "Local:   http://127.0.0.1:${PORT}"
if command -v hostname >/dev/null 2>&1; then
  LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
  if [[ -n "${LAN_IP}" ]]; then
    echo "Mobile:  http://${LAN_IP}:${PORT}"
  fi
fi
echo "Tip: Open on mobile browser -> Add to Home Screen for offline .app mode."
echo "-----------------------------------------"

exec python3 "${SCRIPT_DIR}/server.py" --host "${HOST}" --port "${PORT}"
