# Vibrun — Offline-First Running & Social App (`vibrun.app`)

Minimalist, offline-first **Run Vibes** mobile app delivered as an installable **Progressive Web App (PWA)** + **Android `.apk` cloud build** (Capacitor + GitHub Actions), paired with a zero-dependency **Python 3 + SQLite** sync backend.

---

## Install on Any Mobile Device (3 Ready Paths)

### 1. Instant 1-Link Install — iPhone & Android (GitHub Pages PWA)
After pushing `main` to GitHub, `.github/workflows/mobile-release.yml` automatically publishes the static offline bundle to the `gh-pages` branch (and deploys via workflow mode if selected) over trusted **HTTPS** at `https://teguh-anggar.github.io/vibrun/`:
- **iPhone / iPad (Safari):** Open the link → **Share (↑)** → **Add to Home Screen** → **Add**.
- **Android (Chrome / Brave / Edge):** Open the link → tap **Install Vibrun Now** (or **⋮ → Install app**).

### 2. Direct Downloadable Android `.apk` (`Vibrun-v1.apk`)
Every push to `main` (or manual **Run workflow** in GitHub Actions) compiles a standalone **`Vibrun-v1.apk`** via **Capacitor 6 + Android SDK 34** with Vibrun's launcher icons and GPS/Camera/BLE permissions, then publishes it to both:
- **Direct Phone Download (no unzip needed):** `https://github.com/teguh-anggar/vibrun/releases/download/v1.0-latest/Vibrun-v1.apk`
- **Actions Artifact:** **`Vibrun-v1-Android-APK`** under the **Actions** tab.

### 3. Local Wi-Fi HTTPS Install + QR Scan (From Your Computer)
```bash
chmod +x /home/teguh/Ekraf/strike/vibrun.app/launch-vibrun.sh
/home/teguh/Ekraf/strike/vibrun.app/launch-vibrun.sh
```
This starts:
- **Desktop HTTP:** `http://127.0.0.1:8095`
- **Mobile HTTPS:** `https://<LAN-IP>:8443` (auto-generated SAN TLS cert inside `.certs/`)

Open the **You** tab → **Install on Mobile Device** to scan the built-in offline **QR code** directly with your phone camera. On local Wi-Fi HTTPS, tap **Advanced → Proceed** once to unlock full **Offline Service Worker**, **Live GPS**, **In-App Camera/Video**, and **Web Bluetooth** on your phone.

---

## What's Inside v1

1. **Offline-First & Zero-Data-Loss Durability**
   - Full `IndexedDB` local persistence + Service Worker (`vibrun-shell-v3`) caching PNG icons, app shell, and OpenStreetMap/DEM tiles.
   - Toggle **Online / Offline** in the header to test airplane mode. Queued runs, PBs, photos/videos, likes, replies, wearables, and club joins sync idempotently via `POST /v1/sync`.
   - Unsaved drafts trigger the **Recovery Banner** on reopen; discards go to a **7-day recoverable local trash**.
2. **OpenStreetMap + 3D Terrain Route Tracking**
   - Dual-engine `VibrunMap3D`: live **MapLibre GL JS + OpenStreetMap + Terrarium 3D DEM** online, and an interactive **3D Topographic Canvas Mesh** (drag to orbit, 2D/3D toggle, elevation curtain, pace-colored route, photo/video pins, fly-through replay) offline.
3. **Distance-Based Training Categorization (`5K`, `10K`, `20K`, `>= 50K`)**
   - Auto-categorizes every run and provides structured workouts on the **Train** tab that load straight into the tracker.
4. **Pace-Autonomous Start / Pause / Smart Auto-Stop**
   - **Auto-Start** from `ARMED` when pace meets the running threshold (`<= 9'30"/km`, relaxed for `>= 50K`).
   - **Auto-Pause / Resume** from live pace (protected by **Tunnel Cadence Guard** when a wearable is paired).
   - **Smart Auto-Stop:** cancelable grace countdown after cooldown that trims stationary tail points and atomically commits `PENDING_SAVE_DRAFT`.
5. **PB Vault, Direct In-App Photo & Video, Social & Networking**
   - Two-pointer sliding-window PB detector across `1K`, `5K`, `10K`, `20K`, `Half`, `Marathon`, and `50K Ultra`.
   - Direct in-app **Photo & Video** capture with toggleable minimalist stat overlays (`VIBRUN · KM · PACE · ♥ BPM`).
   - **Vibes** social feed (Run Cards, Threads, Media posts, Kudos, Replies, PNG Share Card export) and **Crew** runner networking (filter by `5K / 10K / 20K / >= 50K`, Follow, Join Pace Clubs).
6. **Wearable Connectivity & Data Sync (v1: Xiaomi Smart Band 9 Active `M2435B1`)**
   - **Native Android BLE inside `Vibrun-v1.apk`** (`@capacitor-community/bluetooth-le` with Android 12–15 `BLUETOOTH_SCAN` `neverForLocation` + `BLUETOOTH_CONNECT`): discovers OS-connected bands linked to **Mi Fitness**, bonded Bluetooth devices, and live BLE scans.
   - **Browser Web Bluetooth** (`0x180D`, `0xFE95`, `0xFEE0` + unfiltered **Scan All Nearby Bluetooth** fallback) + auto-reconnect + **1-Tap Sim BLE**.
   - **Wearable Data Sync:** Live HR (`BPM` + `Z1–Z5`, optical or pace-calibrated fallback), SpO2, steps (`0xFEE0`), kcal, battery `%`, **⟳ Sync Data Now** (persists to `IndexedDB` + `/v1/sync`), **⬇ Import Band Run**, and auto-sync every 15s during active runs.
   - Extensible catalog pre-wired for **Xiaomi Smart Band 9 / 9 Pro**, **Xiaomi Watch S3 / S4**, **Garmin**, **Coros**, and **Apple Watch / Wear OS**.

---

## Useful Commands

```bash
# Regenerate PNG app icons & rich install screenshot
python3 scripts/generate-icons.py

# Prepare clean static PWA bundle (www/) for Cloudflare Pages / Netlify / GitHub Pages
bash scripts/prepare-www.sh

# Run server manually on custom ports (set --https-port 0 to disable TLS)
python3 server.py --host 0.0.0.0 --port 8095 --https-port 8443
```
