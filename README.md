<<<<<<< HEAD
# vibrun
Offline-first running apps
=======
# Vibrun v1 — Mobile Prototype (`vibrun.app`)

Minimalist, offline-first **Run Vibes** mobile app prototype delivered as an installable **Progressive Web App (PWA)** paired with a zero-dependency **Python 3 + SQLite** sync backend.

## Quick Start

```bash
chmod +x /home/teguh/Ekraf/strike/vibrun.app/launch-vibrun.sh
/home/teguh/Ekraf/strike/vibrun.app/launch-vibrun.sh
```

Or run directly:

```bash
python3 /home/teguh/Ekraf/strike/vibrun.app/server.py --host 0.0.0.0 --port 8095
```

- **Desktop preview:** `http://127.0.0.1:8095`
- **Install on Phone (same Wi-Fi):** Open `http://<LAN-IP>:8095` in Safari/Chrome → **Add to Home Screen** (runs standalone offline like a native `.app`!).

## What's Inside v1

1. **Offline-First & Zero-Data-Loss Durability**
   - Full `IndexedDB` local persistence + Service Worker app-shell/tile caching.
   - Toggle **Online / Offline** directly in the header to simulate airplane mode. All runs, PBs, photos/videos, likes, replies, and club joins queue into the local outbox and sync idempotently via `POST /v1/sync`.
   - Closing or reloading with an unsaved run draft triggers the **Recovery Banner** immediately on reopen. Discards move to a **7-day recoverable local trash**.
2. **OpenStreetMap + 3D Terrain Route Tracking**
   - Dual-engine `VibrunMap3D`: live **MapLibre GL JS + OpenStreetMap + Terrarium 3D DEM** when online, and a built-in interactive **3D Topographic Canvas Mesh** (drag to orbit, 2D/3D toggle, elevation curtain, pace-colored route, photo/video pins, and fly-through replay) offline.
3. **Distance-Based Training Categorization (`5K`, `10K`, `20K`, `>= 50K`)**
   - Auto-categorizes every completed run and offers structured workouts on the **Train** tab that load straight into the tracker.
4. **Pace-Autonomous Start / Pause / Smart Auto-Stop**
   - **Auto-Start** from `ARMED` when pace drops below the running threshold (`<= 9'30"/km`, relaxed for `>= 50K`).
   - **Auto-Pause / Resume** from live pace.
   - **Smart Auto-Stop**: cancelable countdown after cooldown that trims stationary tail points and atomically commits `PENDING_SAVE_DRAFT`.
   - Built-in **Pace Auto-Pilot Simulator** drawer lets you test every transition (plus `+1 KM Split` and `Demo 5K PB`) in seconds without leaving your desk.
5. **PB Vault, Direct In-App Photo & Video, Social & Networking**
   - Two-pointer sliding-window PB detector across `1K`, `5K`, `10K`, `20K`, `Half`, `Marathon`, and `50K Ultra`.
   - In-app **Photo & Video** capture with toggleable minimalist stat overlays (`getUserMedia` + `MediaRecorder` + animated synthetic run viewfinder fallback).
   - **Vibes** social feed (Run Cards, Threads, Photo/Video posts, Kudos, Replies, PNG Share Card export) and **Crew** runner networking (filter by `5K / 10K / 20K / >= 50K`, Follow, Join Pace Clubs).
6. **Wearable Connectivity (Smart Band & Smart Watch — v1 Xiaomi Smart Band 9 Active)**
   - Tap **`Band`** in the top bar or the biometric strip on the **Run** tab to open the **Wearable Hub**.
   - **1-Tap Sim BLE:** Instantly pair **Xiaomi Smart Band 9 Active (`M2435B1`)** to preview live Heart Rate (`BPM` + `Z1–Z5`), SpO2, wrist cadence (`spm`), battery `%`, Tunnel Cadence Guard, and animated wrist-haptic buzz cues on splits/auto-start/auto-stop/PBs.
   - **Real Web Bluetooth (`0x180D`):** On Chrome (HTTPS or localhost), enable **Mi Fitness → Profile → Heart Rate Sharing** on your Xiaomi Smart Band 9 Active, then tap **Scan Real BLE** to stream live BPM from the physical band.
   - Extensible catalog pre-wired for **Xiaomi Smart Band 9 / 9 Pro**, **Xiaomi Watch S3 / S4**, **Garmin**, **Coros**, and **Apple Watch / Wear OS** bridges.
>>>>>>> f951d58 (feat: initial Vibrun v1 offline-first 3D run tracker PWA, wearable BLE hub, and system design)
