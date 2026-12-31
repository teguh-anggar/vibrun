# Vibrun — System Design & Business Process Document

> **Tagline:** *Catch your stride. Own your vibe. Offline-first 3D run tracking, pace-smart autonomy, instant photo/video capture, and runner networking.*

---

## 1. Brand Suggestion: Why **Vibrun**?

*(Rebranded from the initial working codename in `ideation.txt`.)*

| Element | Specification |
| :--- | :--- |
| **Product Name** | **Vibrun** (`Vibe` + `Run` / `Vibrant` + Haptic `Vibration`) |
| **Primary Tagline** | *"Catch your stride. Own your vibe."* |
| **Secondary Taglines** | *"Move free. Track offline. Share the rhythm."* · *"No taps wasted. Just pace, terrain, and crew."* |
| **Design Language** | **Minimalist & Run Vibes** — Obsidian Carbon (`#090A0C`) & Chalk White (`#F4F4F0`) high-contrast athletic surfaces, Kinetic Volt (`#D7FF2F`) primary stride accent, Signal Ember (`#FF5722`) live/PB/video pulse, Cyan Pace (`#2CE5C2`) 3D terrain trails, and tabular numerals for jitter-free live metrics. |
| **Brand Pillars** | **1. Zero-Data-Loss Offline Trust** · **2. Pace-Autonomous Flow** (auto start/pause/stop) · **3. Open 3D Terrain for Everyone** (OSM + DEM) · **4. Instant In-App Capture** (photo + video) · **5. Run Culture Networking** (5K to Ultra crews) |

---

## 2. Executive Summary & Problem Statement

**Vibrun** is an offline-first, running-focused tracker and social networking platform built to solve the biggest frustrations runners experience on existing apps:

1. **Zero Data Loss (Solving the "Lost PB" Problem):** Traditional apps often keep a finished workout in volatile UI memory until the user taps "Save." If the app is swiped closed, killed by the OS, or loses signal, the entire run—including a hard-earned Personal Best (PB)—disappears. **Vibrun treats on-device storage as the single source of truth**, using write-ahead local persistence (`WAL`) and atomic `PENDING_SAVE_DRAFT` locking the instant a run ends (whether manually or via Auto-Stop).
2. **Pace-Autonomous Start, Pause & Smart Auto-Stop:** Runners shouldn't fumble with sweaty screens at traffic lights, warmups, or cool-downs. **Vibrun automatically starts, pauses, resumes, and finalizes runs from movement pace** using sensor-fused GPS speed + cadence EMA smoothing, complete with a **smart cancelable grace countdown** and stationary-tail trimming so average pace and PBs remain pure.
3. **100% Offline-First Core:** Login once, then open the app, load cached regional OpenStreetMap 3D tiles, record GPS runs, categorize training tiers (`5K`, `10K`, `20K`, `>= 50K`), compute PBs, shoot photos/videos, and draft social posts with **0% network connectivity**. Everything syncs idempotently when connectivity returns.
4. **Free-Tier OpenStreetMap 3D Route Tracking:** 3D terrain route replay is usually locked behind paid subscriptions due to proprietary map SDK fees. **Vibrun pairs MapLibre with OpenStreetMap (OSM) + Protomaps PMTiles + Open Terrarium DEM elevation tiles**, making 3D terrain, 3D buildings, pace-colored polylines, and fly-through replays free for every runner.
5. **Direct In-App Photo & Video Capture:** Runners can shoot **photos and short video clips (5–30s)** directly inside the active run screen (without pausing GPS), on the post-run review screen (with minimalist Run Vibe stat overlays), and in the social composer—geotagged as pins directly along the 3D OSM trail.
6. **Social Media Sharing & Runner Networking:** Beyond workout logs, **Vibrun blends run cards, photo/video reels, and Threads-style conversations** with **distance-tier runner networking**—connecting runners across `5K`, `10K`, `20K`, and `>= 50K` pace crews, clubs, and group runs.

---

## 3. Requirements

### 3.1 Functional Requirements

| Domain | Core Capabilities |
| :--- | :--- |
| **Authentication & Offline Access** | Sign up / login (Email, Google, Apple). Once signed in, long-lived encrypted local session enables full offline startup, GPS recording, PB detection, camera capture, and draft saving without internet. |
| **Distance-Based Training Categorization** | Structured pre-run plans **and** automatic post-run distance classification across four tiers: **`5K`** (Speed & Rhythm), **`10K`** (Tempo & Threshold), **`20K`** (Long Endurance / Half Prep), and **`>= 50K`** (Ultra Endurance with fueling/hydration alerts and adaptive battery-saver GPS). |
| **Pace-Based Auto Start / Pause / Stop** | **Auto-Start** from Armed standby when sustained pace meets the running threshold (ring-buffered so opening meters are kept). **Auto-Pause / Auto-Resume** immediately on low/recovered pace. **Smart Auto-Stop** triggers a cancelable grace countdown after sustained stationary cooldown, trims stationary tail points, and atomically commits `PENDING_SAVE_DRAFT`. |
| **Personal Best (PB) Engine** | Instant on-device best-effort PB detection across **`1K`**, **`5K`**, **`10K`**, **`20K`**, **`Half (21.1K)`**, **`Marathon (42.2K)`**, **`50K Ultra`**, and **Longest Run**, with improvement delta and celebratory PB cards—computed offline immediately on finish. |
| **OpenStreetMap + 3D Route Tracking** | Interactive **OpenStreetMap (OSM)** base layer with **3D DEM terrain extrusion**, 3D building extrusions, pitch/bearing camera control, pace- and elevation-colored route polyline, kilometer split markers, 3D photo/video pins, 2D/3D toggle, animated 3D fly-through replay, and downloadable offline regional packs. |
| **Direct In-App Photo & Video** | Embedded camera usable mid-run (GPS continues uninterrupted), post-run, and in the social composer. Supports **Photo capture** and **5–30s Video recording**, flash, front/rear lens switch, offline encrypted/private disk storage, route-distance geotagging, and toggleable **Minimalist Run Vibe Stat Overlay** stickers. |
| **In-App Social Share & Networking** | Unified social composer (`RUN_ACTIVITY`, `PHOTO_VIDEO`, `TEXT_THREAD`, `VIBE_SHARE_CARD`), Kudos/Vibes, nested replies, reposts, external PNG share card export, **Following** & **Explore (Exposure)** feeds, **Runner Discovery** filtered by `5K / 10K / 20K / >= 50K` & pace zone, **Pace Crews / Run Clubs**, and group run RSVPs. |
| **Wearable Connectivity (v1: Xiaomi Smart Band 9 Active)** | Pair **smart bands & smart watches**—starting with **Xiaomi Smart Band 9 Active (`Model M2435B1`)**—via direct **BLE 5.3 GATT** (real-time offline streaming) and OS Health Bridges (**Health Connect / Apple HealthKit**). Streams live **Heart Rate (`BPM` + 5 HR Zones `Z1–Z5`)**, **SpO2 (`%`)**, **wrist cadence (`spm`)**, **battery `%`**, and **wrist vibration haptic alerts** during runs. |
| **Crash & Close Protection** | Continuous local checkpointing every 2–5 seconds during a run (`SQLite WAL` on native, `IndexedDB` on PWA). Finishing immediately locks a durable draft. Accidental discards go to a **7-day recoverable local trash**. |
| **Privacy & Safety** | Configurable Privacy Zones (hide start/end coordinates within 200m–1km of home/work), post visibility controls (`Public`, `Followers`, `Only Me`), and automatic EXIF/video location stripping on public uploads. |

### 3.2 Non-Functional Requirements

- **Durability (`RPO <= 5s`):** Running sessions survive crashes, OS memory eviction, swipe-close, airplane mode, and battery drain with at most a few seconds of GPS telemetry loss.
- **100% Offline Core UX:** Record runs, auto-start/pause/stop, inspect 3D cached routes, compute PBs, shoot photos/videos, and compose social drafts with **zero network connectivity**.
- **Low Unit Cost per Free User:** MapLibre (BSD open source) + OpenStreetMap / Protomaps PMTiles + Terrarium DEM + Cloudflare R2 ($0 egress) keeps 3D maps sustainable on the free tier.
- **Battery Efficiency:** Adaptive GPS sampling (`1 Hz` for `5K–20K`, adaptive `0.2–0.5 Hz` battery-saver mode for `>= 50K` ultras) targeting `< 6–8%` battery drain per hour screen-off.
- **Sync Integrity:** Idempotent outbox uploads (`Idempotency-Key` UUIDs) guarantee flaky cellular connections never duplicate runs, media, or social posts.
- **Minimalist Performance:** 60 fps UI animations, `< 200ms` shutter launch for mid-run capture, tabular numerals for live pace/timer stability.

---

## 4. Distance-Based Training Categorization

Vibrun organizes **training plans, automatic run tagging, PB tracking, and runner networking** around four distance tiers:

| Tier | Distance Rule | Training Focus | Example Workouts | Tracker Telemetry Behavior |
| :--- | :--- | :--- | :--- | :--- |
| **`5K` (Speed & Rhythm)** | `< 10.0 km` *(runs `< 5.0 km` tagged `5K Prep / Shakeout` contributing to 5K readiness)* | Cadence, VO2 max, turnover, daily vibe | *5 × 1K Threshold Intervals*, *Tempo 5K Negative Split*, *Easy 3K Shakeout* | `1 Hz` GPS; Auto-Start `<= 9:30 /km`; fast split audio cues every `1 km` |
| **`10K` (Tempo & Threshold)** | `10.0 km – 19.99 km` | Lactate threshold, cruising pace, aerobic strength | *10K Cruise Tempo*, *2 × 3K Race Pace*, *Rolling Hills 12K* | `1 Hz` GPS; Auto-Start `<= 9:45 /km`; pace-zone drift haptics |
| **`20K` (Long Endurance)** | `20.0 km – 49.99 km` | Aerobic base, half/marathon prep, late-stage fatigue resistance | *20K Progressive Long Run*, *21.1K Half Tune-Up*, *28K Marathon Block* | `1 Hz` GPS; Auto-Start `<= 10:00 /km`; optional water reminder every `5 km` |
| **`>= 50K` (Ultra Endurance)** | `>= 50.0 km` | Time-on-feet, power-hike climbing, fueling strategy, mental resilience | *50K Trail Back-to-Back*, *52K Mountain Ultra*, *60K Endurance Test* | Adaptive GPS (`0.2–0.5 Hz` power-save option); relaxed Auto-Start `<= 11:30 /km` & Auto-Pause for steep hikes; fueling alerts every `45 min` |

---

## 5. Pace-Autonomous Engine (Auto-Start, Auto-Pause & Smart Auto-Stop)

To prevent accidental timers, stopped-light pace ruin, and forgotten "Finish" taps, Vibrun uses a **sensor-fused rolling Exponential Moving Average (EMA) pace controller** combining GPS Doppler speed (`speed_mps`) and device step cadence (`steps/min`):

| Transition | Trigger Condition (Default / Category-Aware) | System Behavior |
| :--- | :--- | :--- |
| **Auto-Start** (`ARMED_STANDBY -> RECORDING`) | Sustained pace `<= 9:30 /km` (`speed >= 1.75 m/s`, relaxed to `<= 11:30 /km` for `>= 50K` ultra) **for `3s`** | Backdates the `3s` rolling GPS ring buffer so the opening stride and meters are captured cleanly; emits crisp double haptic pulse. |
| **Auto-Pause** (`RECORDING -> AUTO_PAUSED`) | Pace drops slower than `> 15:00 /km` (`speed < 1.11 m/s`) **for `4s`** | Freezes `moving_time_sec` immediately (while `elapsed_time_sec` continues tracking wall-clock). Stops appending stationary points to average pace calculation. |
| **Auto-Resume** (`AUTO_PAUSED -> RECORDING`) | Pace returns to `<= 11:00 /km` (`speed >= 1.52 m/s`) **for `2s`** | Resumes `moving_time_sec`, reconnects route segment cleanly, and plays subtle resume chime. |
| **Smart Auto-Stop Countdown** (`AUTO_PAUSED -> AUTO_STOP_COUNTDOWN`) | Stationary / walk pace (`> 20:00 /km` / `speed < 0.50 m/s`) persists past **cooldown threshold** (default `180s`, user-configurable) | Triggers a **`15s` cancelable grace countdown** with rhythmic haptic ticks & voice prompt (*"Still running? Stopping in 15 seconds..."*). Resuming pace or tapping **Keep Running** cancels immediately. |
| **Atomic Draft Commit** (`AUTO_STOP_COUNTDOWN -> PENDING_SAVE_DRAFT`) | Grace countdown reaches `0s` | **Trims stationary tail points** from pause/cooldown so average pace & PBs stay pure, computes splits + PBs locally, and atomically writes `PENDING_SAVE_DRAFT` to local DB. |

### 5.1 Wearable Sensor Fusion (Smart Band & Watch Assisted)

When a wearable such as **Xiaomi Smart Band 9 Active (`M2435B1`)** is paired, Vibrun fuses phone GPS with wrist sensors to eliminate false triggers:

- **Cadence-Confirmed Auto-Start (`start_mode = auto_pace_wearable`):** Wrist cadence `>= 152 spm` paired with low-confidence GPS speed (`>= 1.35 m/s`) triggers Auto-Start promptly even under dense tree cover or urban canyons.
- **Tunnel / Canopy Anti-False-Pause Guard:** If GPS speed temporarily drops below the pause threshold while wrist cadence stays `>= 145 spm`, Vibrun holds `RECORDING` for up to `10s` instead of falsely auto-pausing mid-stride.
- **Wrist-Haptic Smart Auto-Stop & Split Cues:** Zero wrist cadence + stationary GPS + declining HR recovery slope sends rhythmic BLE Immediate Alert (`0x1802`) vibration ticks to the band during the `15s` cancelable countdown, every `1 km` split, and on PB detection.

---

## 6. Business Process Flowcharts

### 6.1 End-to-End Business Process Flow

```mermaid
flowchart TD
    Start(["Open Vibrun App"]) --> AuthCheck{"Has Valid Local Session?"}
    AuthCheck -- "No" --> Login["Login or Sign Up (Online Once)"]
    Login --> CacheSession["Store Encrypted Session and Profile Locally"]
    CacheSession --> Home
    AuthCheck -- "Yes" --> DraftCheck{"Unsaved Run Draft Exists?"}

    DraftCheck -- "Yes" --> RecoverBanner["Recovery Banner: Resume or Review Draft"]
    RecoverBanner --> ReviewScreen
    DraftCheck -- "No" --> Home["Home Shell (Run, Train, Vibes, Crew, You)"]

    Home --> Action{"User Action"}

    %% Branch 1: Pace-Autonomous Run Tracking
    Action -- "Start / Arm Run" --> SelectTier["Optional: Load Training Tier (5K, 10K, 20K, >= 50K)"]
    SelectTier --> Armed["ARMED Standby (OSM 3D Map + GPS Ring Buffer)"]
    Armed --> AutoStart{"Pace <= Start Threshold for 3s?"}
    AutoStart -- "Yes" --> ActiveRun["RECORDING (Foreground Service + Local WAL)"]
    ActiveRun --> MidRunEvent{"Mid-Run Event"}
    MidRunEvent -- "Capture Photo / Video" --> InAppCam1["In-App Camera (Photo or 5-30s Video, GPS Active)"]
    InAppCam1 --> ActiveRun
    MidRunEvent -- "Pace Drops" --> AutoPause["AUTO_PAUSED (Moving Timer Frozen)"]
    AutoPause --> ResumeCheck{"Pace Recovers?"}
    ResumeCheck -- "Yes" --> ActiveRun
    ResumeCheck -- "Stationary > Cooldown" --> AutoStopCD["Cancelable 15s Auto-Stop Countdown"]
    AutoStopCD -- "Cancel / Move" --> ActiveRun
    AutoStopCD -- "Countdown Reaches 0" --> TrimDraft["Trim Stationary Tail + Atomic Draft Commit"]
    MidRunEvent -- "Manual Finish" --> TrimDraft
    MidRunEvent -- "OS Kill / Crash" --> AutoRecover["Auto-Recover Active Track on Reopen"]
    AutoRecover --> ActiveRun

    TrimDraft --> LocalCalc["Categorize Tier, Compute Splits, Elevation and PBs"]
    LocalCalc --> ReviewScreen["Post-Run Review Screen (Safe to Close Anytime)"]
    ReviewScreen --> PostRunAction{"User Choice"}
    PostRunAction -- "Victory Photo / Video" --> InAppCam2["In-App Capture + Minimal Vibe Stat Overlay"]
    InAppCam2 --> ReviewScreen
    PostRunAction -- "Export Share Card" --> ShareImg["Generate Minimalist PNG Card for External Apps"]
    ShareImg --> ReviewScreen
    PostRunAction -- "Discard" --> SoftTrash["Move to 7-Day Recoverable Local Trash"]
    PostRunAction -- "Save / Publish" --> SaveLocal["Commit to Local DB + Enqueue Sync Outbox"]

    %% Branch 2: Social & Networking
    Action -- "Create Vibe Post" --> Composer["Unified Composer (Thread, Photo, Video, Run Card)"]
    Composer --> SaveLocal
    Action -- "Browse Vibes / Crew" --> SocialNet["Following & Explore Feed, Pace Crews, Group Runs"]

    %% Sync Engine
    SaveLocal --> NetCheck{"Network Available?"}
    NetCheck -- "No" --> OfflineBadge["Saved Offline Badge (Stats, 3D Route & PB Ready!)"]
    OfflineBadge --> BgWait["Background Sync Worker Awaits Connectivity"]
    BgWait --> SyncEngine
    NetCheck -- "Yes" --> SyncEngine["Idempotent Sync Engine (Outbox Drain)"]

    SyncEngine --> UploadMedia["Upload Photos & Chunked Video via Presigned R2 URLs"]
    UploadMedia --> UploadPayload["POST /v1/sync or /v1/runs with Idempotency-Key"]
    UploadPayload --> CloudProcess["Backend: Privacy Zones, Verify PB, Transcode Video, Strip EXIF"]
    CloudProcess --> FanOut["Fan-Out to Followers, Tier Crews & Explore Feed"]
    FanOut --> Notify["Push Confirmation & Crew Notifications"]
```

### 6.2 Pace-Autonomous & Zero-Data-Loss Lifecycle (State Machine)

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> ARMED_STANDBY: Tap Arm Run (or Select Tier Plan)
    ARMED_STANDBY --> RECORDING: Auto-Start (Sustained Running Pace)
    IDLE --> RECORDING: Manual Force Start

    state RECORDING {
        [*] --> TRACKING
        TRACKING --> CHECKPOINT: Every 2-5s flush to Local WAL
        CHECKPOINT --> TRACKING
        TRACKING --> CAPTURING_MEDIA: Shoot Photo or Video (GPS Active)
        CAPTURING_MEDIA --> TRACKING: Saved locally with route pin
    }

    RECORDING --> AUTO_PAUSED: Pace > Pause Threshold (4s)
    RECORDING --> MANUAL_PAUSED: User Tap Pause
    AUTO_PAUSED --> RECORDING: Pace <= Resume Threshold (2s)
    MANUAL_PAUSED --> RECORDING: User Tap Resume

    AUTO_PAUSED --> AUTO_STOP_COUNTDOWN: Stationary > Cooldown Window
    AUTO_STOP_COUNTDOWN --> RECORDING: Pace Resumes or Tap Keep Running
    AUTO_STOP_COUNTDOWN --> PENDING_SAVE_DRAFT: Countdown Hits 0 (Trim Tail + Atomic Commit)

    RECORDING --> INTERRUPTED: OS Kill / Crash / Battery Dead
    AUTO_PAUSED --> INTERRUPTED: OS Kill / Crash
    INTERRUPTED --> RECORDING: Reopen App (Resume Session)
    INTERRUPTED --> PENDING_SAVE_DRAFT: Reopen App (End & Review)

    RECORDING --> PENDING_SAVE_DRAFT: Tap Finish (Immediate Atomic Commit)
    MANUAL_PAUSED --> PENDING_SAVE_DRAFT: Tap Finish (Immediate Atomic Commit)
    AUTO_PAUSED --> PENDING_SAVE_DRAFT: Tap Finish (Trim Pause Tail + Commit)

    note right of PENDING_SAVE_DRAFT
        Closing or killing the app NEVER loses data.
        Tier (5K/10K/20K/>=50K), splits & PBs are persisted locally.
    end note

    PENDING_SAVE_DRAFT --> SOFT_DELETED: Confirm Discard (7-Day Trash)
    SOFT_DELETED --> PENDING_SAVE_DRAFT: Restore
    SOFT_DELETED --> [*]: Auto-purge after 7 days

    PENDING_SAVE_DRAFT --> SAVED_LOCAL_UNSYNCED: Tap Save or Share
    SAVED_LOCAL_UNSYNCED --> SYNCING: Network Available (Outbox Worker)
    SYNCING --> SAVED_LOCAL_UNSYNCED: Retry with Exponential Backoff
    SYNCING --> SYNCED: Server 200/201 Confirmed
    SYNCED --> [*]
```

### 6.3 Offline-to-Online Sync & Photo/Video Upload Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Runner
    participant App as Vibrun Mobile App
    participant LocalDB as Local DB (SQLite / IndexedDB)
    participant API as Vibrun API Gateway
    participant R2 as Object Storage (R2 / S3)
    participant Worker as Async Workers

    Runner->>App: Finishes 10.2K run (or Auto-Stop reaches 0s) & closes app
    App->>LocalDB: Atomic Write: PENDING_SAVE_DRAFT + tier=10K + PBs + trimmed track
    Note over Runner,LocalDB: Zero data lost even if killed completely offline!

    Runner->>App: Reopens app offline, shoots Victory Video (12s) with Stat Overlay
    App->>LocalDB: Save WebM/MP4 + poster thumb, enqueue sync_outbox (client_id: uuid-789)

    Note over App: Device regains Wi-Fi / Cellular
    App->>LocalDB: Background Sync Worker reads pending outbox batch
    App->>API: POST /v1/media/presign (photo hash + video multipart manifest)
    API-->>App: Presigned PUT URLs + media_ids
    App->>R2: PUT photo & chunked video blobs (resumable upload)
    R2-->>App: 200 OK

    App->>API: POST /v1/runs (Idempotency-Key: uuid-789, track, tier, media_ids, caption)
    API->>API: Deduplicate by Idempotency-Key, apply Privacy Zones, store run
    API-->>App: 201 Created (server_run_id, server_post_id)
    App->>LocalDB: Mark SAVED_LOCAL_UNSYNCED -> SYNCED

    API->>Worker: Publish RunSyncedEvent
    Worker->>Worker: Verify PBs, strip EXIF, transcode video HLS/MP4, generate 3D preview & fan-out
```

### 6.4 In-App Social Sharing & Runner Networking Flow

```mermaid
flowchart LR
    Create["Runner Creates Content"] --> Type{"Post Type"}
    Type -- "Run Activity" --> RunCard["Run Card (Tier Badge, Stats, 3D OSM Preview, Media Pins)"]
    Type -- "Photo / Video" --> MediaCard["In-App Photo or Short Video Reel + Vibe Overlay"]
    Type -- "Text Thread" --> ThreadCard["Run Thoughts, Race Reports, Fueling & Gear Q&A"]

    RunCard --> Privacy{"Visibility Setting"}
    MediaCard --> Privacy
    ThreadCard --> Privacy

    Privacy -- "Only Me" --> PrivateLog["Personal Training Vault Only"]
    Privacy -- "Followers" --> FollowerFeed["Following Feed (Chronological)"]
    Privacy -- "Public" --> PublicFeeds["Following + Explore Exposure + External Share Card"]

    PublicFeeds --> Network{"Runner Networking"}
    Network --> TierMatch["Filter Runners by Tier (5K, 10K, 20K, >= 50K) & Pace"]
    Network --> Clubs["Pace Crews & Run Clubs (RSVP Group Runs)"]
    Network --> Engage["Kudos / Vibes, Nested Replies, Reposts & Follows"]
    Engage --> Exposure["Creator Exposure & Local Run Culture Loop"]
```

### 6.5 Wearable BLE Pairing & Live Biometric Fusion Sequence (Xiaomi Smart Band 9 Active)

```mermaid
sequenceDiagram
    autonumber
    actor Runner
    participant Band as Xiaomi Smart Band 9 Active (M2435B1)
    participant Hub as Vibrun BLE Hub
    participant Engine as PaceAutoController
    participant LocalDB as Local DB (SQLite / IndexedDB)

    Runner->>Band: Enables Heart Rate Sharing in Mi Fitness
    Runner->>Hub: Taps Pair Band 9 Active (BLE 5.3 / Web Bluetooth)
    Hub->>Band: GATT Connect (0x180D HR, 0x1814 RSC, 0x180F Battery, 0x1802 Alert)
    Band-->>Hub: Battery 92% + Device Info (Model M2435B1)
    Hub->>LocalDB: Persist paired wearable (offline-ready + queue sync)

    Note over Runner,LocalDB: Active Run (100% Offline Supported)
    Band-->>Hub: Notify 0x2A37 (HR BPM + RR) & 0x2A53 (Cadence spm)
    Hub->>Engine: Fuse live wrist cadence + HR zone with Phone GPS speed
    Engine->>Engine: Tunnel Guard holds RECORDING if cadence >= 145 spm
    Engine-->>Hub: Split / Auto-Start / Auto-Stop Countdown event
    Hub->>Band: Write 0x1802 / 0x2A06 Immediate Alert (Wrist Haptic Buzz)
    Hub->>LocalDB: Checkpoint HR, Zone (Z1-Z5), Cadence & GPS to WAL
```

---

## 7. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Client["Mobile Client (iOS / Android Native & Offline-First PWA)"]
        UI["Minimalist Run Vibes UI (Run, Train, Vibes, Crew, You)"]
        PaceAut["Pace-Autonomous Engine (Auto-Start, Pause, Smart Stop)"]
        LocSvc["Foreground GPS + Accelerometer Sensor Fusion"]
        WearHub["Wearable BLE & Health Hub (Xiaomi Band 9 Active, Smart Watches)"]
        CamMod["In-App Camera Engine (Photo + Video + Overlay Compositor)"]
        Map3D["MapLibre 3D + OSM Vector/Raster + Terrarium DEM"]
        StatsEng["On-Device Tier Categorizer, Splits & PB Engine"]
        SyncWkr["Background Sync Worker (Idempotent Outbox)"]
        LocalStore[("SQLite WAL / IndexedDB + Media Blobs + Offline Tile Cache")]

        UI --> PaceAut
        UI --> CamMod
        UI --> Map3D
        UI --> WearHub
        LocSvc --> PaceAut
        WearHub --> PaceAut
        WearHub --> LocalStore
        PaceAut --> LocalStore
        CamMod --> LocalStore
        LocalStore --> StatsEng
        LocalStore --> SyncWkr
    end

    subgraph Edge["Edge & CDN Layer"]
        CDN["Cloudflare CDN (PMTiles OSM, DEM Terrain, Video/Photo Cache)"]
        APIGW["API Gateway (Auth, Rate Limit, TLS, Idempotency)"]
    end

    subgraph Backend["Backend Services (Modular Monolith)"]
        AuthSvc["Auth & Profile Service"]
        ActivitySvc["Run Activity, Tier & Telemetry Service"]
        SocialSvc["Social Vibes, Threads & Exposure Service"]
        NetworkSvc["Runner Networking, Clubs & Group Runs Service"]
        MediaSvc["Media Upload & Privacy Service"]
    end

    subgraph Async["Event Bus & Async Workers"]
        Queue[("Message Queue (NATS / SQS)")]
        PBWorker["PB Verification & Tier Analytics Worker"]
        MediaWorker["Image Optimizer, Video Transcoder & EXIF Stripper"]
        FeedWorker["Feed Fan-Out & Exposure Ranker"]
    end

    subgraph Data["Data & Storage Layer"]
        PG[("PostgreSQL + PostGIS (Users, Runs, Posts, Clubs, Graph)")]
        Redis[("Redis (Feed Caches, Idempotency Keys, Hot Crews)")]
        ObjStore[("Cloudflare R2 / S3 (Photos, Videos, Tracks, OSM PMTiles)")]
    end

    SyncWkr -->|HTTPS REST/JSON| APIGW
    UI -->|HTTPS REST/JSON| APIGW
    Map3D -->|Fetch OSM Vector & DEM Tiles| CDN
    UI -->|Load Media & Previews| CDN
    SyncWkr -->|Direct Presigned PUT| ObjStore

    APIGW --> AuthSvc
    APIGW --> ActivitySvc
    APIGW --> SocialSvc
    APIGW --> NetworkSvc
    APIGW --> MediaSvc

    AuthSvc --> PG
    ActivitySvc --> PG
    ActivitySvc --> ObjStore
    SocialSvc --> PG
    SocialSvc --> Redis
    NetworkSvc --> PG
    MediaSvc --> ObjStore

    ActivitySvc --> Queue
    SocialSvc --> Queue
    MediaSvc --> Queue

    Queue --> PBWorker
    Queue --> MediaWorker
    Queue --> FeedWorker

    PBWorker --> PG
    MediaWorker --> ObjStore
    FeedWorker --> Redis
    ObjStore --> CDN
```

---

## 8. Deep-Dive on Key Architectural Decisions

### 8.1 Sustainable Free-Tier OpenStreetMap + 3D Terrain Stack

Why pay per-MAU fees when open data gives runners richer terrain fidelity?

- **Renderer:** **MapLibre Native** (iOS/Android) and **MapLibre GL JS** (PWA/Web) — BSD open-source license, `$0` per-MAU SDK fee, native 3D pitch/bearing, sky atmosphere, and smooth animated fly-throughs.
- **OpenStreetMap Base Layer:** Self-hosted **Protomaps (PMTiles)** built from **OpenStreetMap** data stored on **Cloudflare R2** (`$0` egress) — delivering vector streets, parks, trails, water, and **3D building extrusions** (plus OSM standard raster tile fallback). Always carries proper `© OpenStreetMap contributors` attribution.
- **3D Terrain Elevation (DEM):** Open **AWS Terrain Tiles / Mapzen Terrarium RGB-encoded elevation tiles** decoded on the GPU by MapLibre for live 3D hills, ridges, and mountain trails.
- **Offline 3D Resilience:**
  - Cached regional PMTiles + DEM tile packs stored locally on-device for off-grid trail runners.
  - Lightweight **3D Topographic Canvas Mesh Fallback** inside the PWA when running completely cold offline without cached map tiles—preserving interactive drag/tilt 3D route inspection, elevation ridges, pace colors, and photo/video pins.

### 8.2 Direct In-App Photo & Video Architecture

- **Native:** **CameraX** (Android) & **AVFoundation** (iOS) with simultaneous preview/capture session without interrupting foreground GPS.
- **Mobile PWA (`vibrun.app`):** **`getUserMedia` + `MediaRecorder`** supporting instant JPEG photo capture and short WebM/MP4 run clips (plus an animated kinetic fallback viewfinder when hardware cameras are unavailable).
- **Minimalist Run Vibe Stat Overlays:** Client-side canvas compositing burns crisp, optional stat overlays (`VIBRUN · 10.04 KM · 4'41"/KM · 10K TEMPO · NEW PB`) onto photos and overlays them onto shareable video cards.
- **Offline Queue & Safety:** Media blobs persist immediately to device-private storage (`SQLite` file refs / `IndexedDB` blobs), tagged with `run_id`, `distance_m`, and GPS pin coordinates. Backend strips EXIF/metadata location before public fan-out.

### 8.3 Zero-Data-Loss 4-Layer Durability Model

1. **OS-Protected Recording Process:** Android `ForegroundService` (`location`) & iOS `CLBackgroundActivitySession` prevent eviction.
2. **Write-Ahead Local Persistence:** High-frequency `(ts_ms, lat, lng, alt_m, acc_m, speed_mps, cadence_spm)` points flush in atomic batches every 2–5 seconds.
3. **Instant Atomic Draft Commit:** Both Manual Finish and Smart Auto-Stop immediately write `PENDING_SAVE_DRAFT` with computed distance tier, splits, and PBs before showing the review UI.
4. **7-Day Soft-Delete Trash:** Accidental discards remain locally recoverable for 7 days.

### 8.4 Distance-Tier Social Networking & Exposure Engine

- **Unified Post Model (`RUN_ACTIVITY`, `PHOTO_VIDEO`, `TEXT_THREAD`, `VIBE_SHARE_CARD`)** keeps social storytelling native alongside telemetry.
- **Crew & Discovery Matching:** Runners filter peers and clubs by **target distance tier (`5K`, `10K`, `20K`, `>= 50K`)**, home city, and typical easy pace—so a first-time 5K runner and a 50K trail ultra runner both immediately find relevant community.
- **Exposure Ranking Signals:** Freshness, local city proximity, active conversation velocity, PB milestone boosts, and a **New Runner Exposure Boost** so small accounts gain organic visibility.

### 8.5 Wearable Connectivity Architecture (Reference Driver: Xiaomi Smart Band 9 Active)

Vibrun uses a pluggable **`WearableAdapter`** architecture so new smart bands and smart watches drop in without rewriting tracking or sync logic—launching with **Xiaomi Smart Band 9 Active (`Model M2435B1`)**:

- **Why Connected GPS + Wrist Biometrics:** Xiaomi Smart Band 9 Active is an ultra-light, 18-day battery band without built-in GPS. Pairing it with Vibrun combines **Vibrun's phone GPS + offline 3D OSM terrain** with the band's **PPG heart rate sensor, SpO2, 3-axis accelerometer wrist cadence, and haptic motor**.
- **Dual-Path Connection Model:**
  1. **Path A — Direct Live BLE 5.3 GATT (Offline Mid-Run):** Uses standard Bluetooth SIG profiles (enabled via *Mi Fitness → Heart Rate Sharing*) plus native Xiaomi service discovery:
     - `0x180D` **Heart Rate Service** (`0x2A37` Heart Rate Measurement: 8/16-bit BPM, contact status, RR intervals)
     - `0x1814` **Running Speed & Cadence** (`0x2A53` speed, cadence `spm`, running flag)
     - `0x180F` **Battery Service** (`0x2A19` battery `%`) & `0x180A` **Device Information**
     - `0x1802` **Immediate Alert** (`0x2A06` wrist haptic vibration cues)
     - `0xFE95` **Xiaomi BLE Service** (native ECDH/Mi Fitness session adapter on iOS/Android; Web Bluetooth API on PWA `vibrun.app`)
  2. **Path B — OS Health Bridge & Multi-Brand Watch Adapters:** `Mi Fitness ↔ Health Connect (Android) / HealthKit (iOS) ↔ Vibrun` for historical workout sync, plus standard BLE HR broadcast drivers for **Xiaomi Smart Band 9 / 9 Pro**, **Xiaomi Watch S3 / S4**, **Garmin**, **Coros**, **Apple Watch**, and **Wear OS**.

---

## 9. Data Model (Entity-Relationship Diagram)

```mermaid
erDiagram
    USERS ||--o{ RUN_ACTIVITIES : records
    USERS ||--o{ WEARABLE_DEVICES : pairs
    USERS ||--o{ POSTS : authors
    USERS ||--o{ PERSONAL_BESTS : holds
    USERS ||--o{ FOLLOWS : initiates
    USERS ||--o{ FOLLOWS : receives
    USERS ||--o{ PRIVACY_ZONES : configures
    USERS ||--o{ CLUB_MEMBERS : joins
    RUN_CLUBS ||--o{ CLUB_MEMBERS : includes
    RUN_CLUBS ||--o{ GROUP_RUNS : hosts
    TRAINING_PLANS ||--o{ RUN_ACTIVITIES : guides
    WEARABLE_DEVICES ||--o{ RUN_ACTIVITIES : enriches

    RUN_ACTIVITIES ||--o| POSTS : shared_as
    RUN_ACTIVITIES ||--o{ RUN_SPLITS : has
    RUN_ACTIVITIES ||--o{ MEDIA_ASSETS : contains

    POSTS ||--o{ MEDIA_ASSETS : attaches
    POSTS ||--o{ POST_REPLIES : has
    POSTS ||--o{ POST_LIKES : receives
    POSTS ||--o{ POSTS : quotes_or_replies_to

    USERS {
        uuid id PK
        string username UK
        string display_name
        string bio
        string avatar_url
        string home_city
        string primary_tier "5K | 10K | 20K | 50K_PLUS"
        int typical_pace_sec_km
        string unit_pref "km | mi"
        timestamp created_at
    }

    TRAINING_PLANS {
        uuid id PK
        string category "5K | 10K | 20K | 50K_PLUS"
        string title
        int target_distance_m
        int target_pace_sec_km
        int weekly_volume_km
        string description
    }

    PRIVACY_ZONES {
        uuid id PK
        uuid user_id FK
        geography center_point "PostGIS Point"
        int radius_meters "200 to 1000"
    }

    WEARABLE_DEVICES {
        uuid id PK
        uuid user_id FK
        string device_type "SMART_BAND | SMART_WATCH"
        string brand "Xiaomi | Garmin | Coros | Apple"
        string model_code "M2435B1"
        string display_name "Xiaomi Smart Band 9 Active"
        string ble_mac_or_id
        string protocol "BLE_GATT | HEALTH_CONNECT | HEALTHKIT"
        int battery_pct
        timestamp last_connected_at
    }

    RUN_ACTIVITIES {
        uuid id PK
        uuid client_run_id UK "Idempotency key"
        uuid user_id FK
        uuid training_plan_id FK "Nullable"
        uuid wearable_device_id FK "Nullable"
        string title
        string distance_category "5K | 10K | 20K | 50K_PLUS"
        string start_mode "auto_pace | auto_pace_wearable | manual"
        string stop_mode "auto_pace_countdown | manual"
        timestamp started_at
        timestamp finished_at
        int moving_time_sec
        int elapsed_time_sec
        int paused_time_sec
        float distance_meters
        float elevation_gain_m
        float avg_pace_sec_per_km
        int avg_hr_bpm "Nullable"
        int max_hr_bpm "Nullable"
        int avg_cadence_spm "Nullable"
        string dominant_hr_zone "Z1 | Z2 | Z3 | Z4 | Z5"
        string raw_track_url "Compressed JSON/Protobuf in R2"
        geometry route_linestring "PostGIS LineString (privacy-trimmed)"
        boolean is_pb
        string visibility "public | followers | private"
        timestamp created_at
    }

    RUN_SPLITS {
        uuid id PK
        uuid run_id FK
        int split_index "1, 2, 3..."
        float distance_meters
        int duration_sec
        float elevation_diff_m
    }

    PERSONAL_BESTS {
        uuid id PK
        uuid user_id FK
        uuid run_id FK
        string category "1K | 5K | 10K | 20K | HALF | MARATHON | 50K"
        int duration_sec
        timestamp achieved_at
    }

    POSTS {
        uuid id PK
        uuid client_post_id UK "Idempotency key"
        uuid user_id FK
        uuid run_id FK "Nullable"
        uuid parent_post_id FK "Nullable (Threads)"
        uuid quoted_post_id FK "Nullable"
        string post_type "RUN_ACTIVITY | PHOTO_VIDEO | TEXT_THREAD"
        string category_tag "5K | 10K | 20K | 50K_PLUS"
        text body
        string visibility "public | followers | private"
        int like_count
        int reply_count
        int repost_count
        timestamp created_at
    }

    MEDIA_ASSETS {
        uuid id PK
        uuid user_id FK
        uuid post_id FK "Nullable"
        uuid run_id FK "Nullable"
        string media_type "PHOTO | VIDEO"
        string source "in_app_camera | gallery"
        int duration_sec "Nullable for photos"
        boolean has_stat_overlay
        string storage_url
        string thumb_url
        float route_distance_m "Nullable: mid-run km pin"
        geography captured_point "Privacy-stripped publicly"
        timestamp captured_at
    }

    RUN_CLUBS {
        uuid id PK
        string name
        string city
        string focus_tier "5K | 10K | 20K | 50K_PLUS"
        string schedule_label
        int member_count
    }

    CLUB_MEMBERS {
        uuid club_id PK, FK
        uuid user_id PK, FK
        timestamp joined_at
    }

    GROUP_RUNS {
        uuid id PK
        uuid club_id FK
        string title
        string distance_tier "5K | 10K | 20K | 50K_PLUS"
        timestamp meetup_at
        string meetup_place
    }

    FOLLOWS {
        uuid follower_id PK, FK
        uuid following_id PK, FK
        timestamp created_at
    }

    POST_LIKES {
        uuid user_id PK, FK
        uuid post_id PK, FK
        timestamp created_at
    }

    POST_REPLIES {
        uuid id PK
        uuid post_id FK
        uuid user_id FK
        uuid parent_reply_id FK "Nullable"
        text body
        timestamp created_at
    }
```

### Local Client-Only Stores (SQLite WAL / IndexedDB)

1. `active_session`: Live/armed/paused session metadata, active `training_plan_id`, `state`, `accumulated_moving_ms`, and auto-stop countdown state.
2. `track_points`: Append-only GPS + cadence log (`session_id`, `seq_no`, `ts_ms`, `lat`, `lng`, `alt_m`, `acc_m`, `speed_mps`, `is_stationary_tail`).
3. `media_blobs`: Local photo/video binaries + poster thumbnails ready for offline playback and outbox upload.
4. `sync_outbox`: Persistent queue (`outbox_id`, `entity_type`, `client_id`, `payload_json`, `retry_count`, `status`) drained idempotently on reconnect.

---

## 10. Core API Design (REST Overview)

All write endpoints accept an `Idempotency-Key` header (client-generated UUID) to guarantee safe retries over flaky mobile connections.

| Method & Endpoint | Purpose | Key Details |
| :--- | :--- | :--- |
| `GET /api/health` | Service health check | Returns status, server time, and DB readiness. |
| `GET /v1/bootstrap` | Initial sync payload | Returns feed posts, clubs, runner directory, and server-verified PBs. |
| `POST /v1/auth/login` | Authenticate user | Returns short-lived JWT + long-lived Refresh Token for offline continuity. |
| `POST /v1/media/presign` | Presigned photo/video URLs | Supports single `PUT` for photos and multipart upload for videos (`PHOTO | VIDEO`). |
| `POST /v1/runs` | Sync completed run | Header: `Idempotency-Key`. Stores track, `distance_category`, `start_mode`, `stop_mode`, splits, PBs, and optional linked post. |
| `GET /v1/runs/{id}/track` | Fetch 3D OSM track data | Returns GeoJSON + elevation + pace segments + mid-run photo/video pins (privacy-trimmed for non-owners). |
| `GET /v1/users/me/pbs` | Fetch Personal Bests | Returns `1K`, `5K`, `10K`, `20K`, `HALF`, `MARATHON`, `50K`, and longest run. |
| `GET /v1/users/me/wearables` | List paired wearables | Returns paired smart bands & smart watches (including Xiaomi Smart Band 9 Active). |
| `POST /v1/users/me/wearables` | Register/update wearable | Stores device model, BLE/Health protocol, battery `%`, and connection timestamp. |
| `POST /v1/posts` | Create Vibe / Thread / Media post | Header: `Idempotency-Key`. Supports `RUN_ACTIVITY`, `PHOTO_VIDEO`, `TEXT_THREAD`. |
| `POST /v1/posts/{id}/like` | Toggle Kudos / Vibe | Idempotent engagement action. |
| `POST /v1/posts/{id}/replies` | Add threaded reply | Supports nested runner discussions. |
| `POST /v1/network/follow` | Follow / unfollow runner | Updates runner social graph. |
| `POST /v1/network/clubs/{id}/join` | Join / leave Pace Crew | Updates club membership & group run visibility. |
| `POST /v1/sync` | Batch outbox sync | Drains queued offline mutations (`runs`, `posts`, `likes`, `replies`, `follows`, `clubs`) atomically with idempotency tracking. |

---

## 11. Recommended Tech Stack

| Layer | Production Mobile Stack | Local v1 Prototype (`vibrun.app/`) |
| :--- | :--- | :--- |
| **Client Shell** | **Flutter** or **React Native (Expo bare)** with native foreground GPS & camera plugins | **Installable Offline-First Mobile PWA** (`manifest.webmanifest` + `sw.js` Service Worker) |
| **Local Persistence** | **SQLite (`WAL` mode)** | **IndexedDB** (`active_session`, `track_points`, `runs`, `pbs`, `media_blobs`, `sync_outbox`) |
| **3D Maps** | **MapLibre Native + OSM Protomaps PMTiles + Terrarium DEM** | **MapLibre GL JS + OpenStreetMap + Terrarium 3D DEM** + Zero-Dependency Offline 3D Canvas Terrain Fallback |
| **In-App Camera** | **CameraX (Android) / AVFoundation (iOS)** | **`getUserMedia` + `MediaRecorder` (Photo & Video)** + Stat Overlay compositor + synthetic run viewfinder fallback |
| **Wearable Hub** | **Native BLE GATT (`0x180D`, `0x1814`, `0x1802`, `0xFE95`) + Health Connect / HealthKit** | **Web Bluetooth API (`0x180D`/`0x1814`/`0x180F`/`0x1802`) + Xiaomi Smart Band 9 Active Simulator** |
| **Backend API** | **Go (Fiber/Chi)** or **TypeScript (Fastify/NestJS)** | **Zero-Dependency Python 3 (`server.py` + `sqlite3`)** |
| **Database & Storage** | **PostgreSQL + PostGIS + Redis + Cloudflare R2** | **SQLite (`vibrun.db`)** with idempotency keys table |

---

## 12. Edge Cases, Privacy & Reliability Checklist

1. **GPS Drift & Tunnels:** Kalman + speed-sanity filter discards points with accuracy `> 30m` or impossible instantaneous speed `> 12 m/s` so tunnels/high-rises never create fake PBs or trigger false Auto-Starts.
2. **Offline Clock Skew:** Measure elapsed/moving durations using monotonic timers (`SystemClock.elapsedRealtime()` / `ProcessInfo.systemUptime` / `performance.now()`) rather than relying solely on wall-clock time.
3. **Pure Pace on Auto-Stop:** Freeze `moving_time_sec` at the moment `AUTO_PAUSED` starts and strip stationary tail points on Auto-Stop commit so waiting through cooldown never degrades average pace.
4. **Privacy Zones:** Trim first/last `N` meters (default `300m`) on public `RUN_ACTIVITY` GeoJSON routes while keeping the owner's private full track and true distance intact.
5. **Low Storage Offline:** Check available disk space before recording HD video; prioritize GPS telemetry persistence over high-bitrate video capture if space runs low.

---

## 13. Phased Delivery Roadmap

### Phase 1 — Mobile v1 Prototype (`vibrun.app/`) — Delivered
- Rebranded minimalist & run-vibes mobile-first PWA (`vibrun.app/`) installable offline with local Python/SQLite sync server.
- Distance-based training categorization (`5K`, `10K`, `20K`, `>= 50K`) with structured workouts loadable directly into the tracker.
- Pace-autonomous Auto-Start, Auto-Pause/Resume, and Smart Cancelable Auto-Stop Countdown with atomic draft commit & crash recovery.
- OpenStreetMap + 3D terrain route viewer (MapLibre GL + Terrarium DEM + seamless offline 3D terrain mesh fallback) with fly-through replay and photo/video pins.
- On-device PB detection (`1K`, `5K`, `10K`, `20K`, `Half`, `Marathon`, `50K`) & trophy vault.
- **Wearable Connectivity v1 (Xiaomi Smart Band 9 Active `M2435B1`)**: Web Bluetooth GATT driver + realistic BLE simulator, live HR (`BPM` + `Z1–Z5`), wrist cadence (`spm`), tunnel cadence guard, wrist-haptic cues, and extensible smart band/watch catalog.
- **Mobile Installation & Packaging Pipeline**: Full PNG/maskable app icons (`192`, `512`, `maskable-512`, `apple-touch-icon-180`, rich install screenshot), relative-path GitHub Pages PWA deploy, dual HTTP/HTTPS (`:8095` / `:8443`) local Wi-Fi server with SAN TLS cert + offline ISO QR installer (`js/install.mjs`), and **Capacitor + GitHub Actions** workflow generating downloadable `Vibrun-v1.apk`.
- Direct in-app Photo & Video capture with Minimalist Vibe Stat Overlays, unified social feed (`Vibes`), and distance-tier Runner Networking (`Crew`).

### Phase 2 — Native Beta & Off-Grid Terrain Packs
- Flutter / React Native native shell wrapping CameraX/AVFoundation, background OS location services, and native MapLibre PMTiles.
- Native `0xFE95` Xiaomi BLE session adapter + Health Connect / Apple HealthKit bidirectional workout sync.
- Downloadable regional offline OSM + DEM tile packs for `>= 50K` mountain/trail ultras.
- Resumable chunked video uploads to Cloudflare R2 + server-side EXIF stripping & HLS transcoding.

### Phase 3 — Community Scale & Multi-Brand Watch Ecosystem
- Live group-run beacon tracking inside Pace Crews, weekly tier challenges (`5K` to `50K+`), and route discovery.
- Direct native watch apps & cloud integrations for **Xiaomi Watch S3/S4**, **Garmin**, **Coros**, **Apple Watch**, and **Wear OS**.
