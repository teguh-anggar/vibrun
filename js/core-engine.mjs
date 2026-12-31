/**
 * Vibrun Core Engine (Pure Isomorphic Module — runs in Browser & Node.js)
 * - Distance-based Training Categorization (5K, 10K, 20K, >= 50K)
 * - Pace-Autonomous Start / Pause / Smart Cancelable Auto-Stop State Machine
 * - On-Device Two-Pointer Sliding-Window PB Detector
 * - Haversine Distance, Splits, Elevation, and Preset Terrain Route Generators
 */

export const DISTANCE_TIERS = [
  { id: '5K', shortLabel: '5K', label: '5K Rhythm', targetMeters: 5000, zone: 'Speed & Rhythm', accent: '#D7FF2F', defaultStartPaceSec: 570 },
  { id: '10K', shortLabel: '10K', label: '10K Tempo', targetMeters: 10000, zone: 'Threshold & Tempo', accent: '#2CE5C2', defaultStartPaceSec: 585 },
  { id: '20K', shortLabel: '20K', label: '20K Endurance', targetMeters: 20000, zone: 'Long Endurance', accent: '#FF5722', defaultStartPaceSec: 600 },
  { id: '50K_PLUS', shortLabel: '50K+', label: '>= 50K Ultra', targetMeters: 50000, zone: 'Ultra Endurance', accent: '#A78BFA', defaultStartPaceSec: 690 },
];

export const TRAINING_PROGRAMS = [
  {
    id: 'prog-5k-vibe',
    category: '5K',
    title: '5K Rhythm & Speed',
    subtitle: 'Build cadence, kick speed & effortless daily vibes',
    targetMeters: 5000,
    weeklyKm: 28,
    paceRange: "4'20\"–5'15\"/km",
    gpsMode: '1 Hz Precision',
    fuelNote: 'Water before start · quick cool-down walk',
    routePreset: '5K',
    workouts: [
      { title: 'Shakeout 3K Prep', distMeters: 3000, desc: 'Easy turnover + 4×20s strides' },
      { title: '5×1K Threshold', distMeters: 5000, desc: 'Fast rhythm with 90s float recovery' },
      { title: 'Golden Hour 5K TT', distMeters: 5000, desc: 'All-out PB effort, negative split finish' },
    ],
  },
  {
    id: 'prog-10k-tempo',
    category: '10K',
    title: '10K Cruise Tempo',
    subtitle: 'Hold strong aerobic threshold from km 1 to km 10',
    targetMeters: 10000,
    weeklyKm: 46,
    paceRange: "4'45\"–5'30\"/km",
    gpsMode: '1 Hz Precision',
    fuelNote: 'Sip electrolytes around km 5',
    routePreset: '10K',
    workouts: [
      { title: '2×3K Cruise Blocks', distMeters: 10000, desc: 'Steady lactate pace, minimal drift' },
      { title: 'Rolling Hills 12K', distMeters: 12000, desc: 'Power climbs + relaxed downhill flow' },
      { title: '10K Progression Lock', distMeters: 10000, desc: 'Drop 5s/km every 2 km' },
    ],
  },
  {
    id: 'prog-20k-endurance',
    category: '20K',
    title: '20K Long Endurance',
    subtitle: 'Half-distance durability & negative-split stamina',
    targetMeters: 20000,
    weeklyKm: 64,
    paceRange: "5'05\"–6'00\"/km",
    gpsMode: '1 Hz Standard',
    fuelNote: 'Hydrate every 5 km · gel or dates at 45 min',
    routePreset: '20K',
    workouts: [
      { title: 'Sunday 20K Flow', distMeters: 20000, desc: 'Easy aerobic first 14K, steady finish' },
      { title: '21.1K Half Tune-Up', distMeters: 21097, desc: 'Simulate race fueling & pace lock' },
      { title: '24K Time-on-Feet', distMeters: 24000, desc: 'Build late-stage leg resilience' },
    ],
  },
  {
    id: 'prog-50k-ultra',
    category: '50K_PLUS',
    title: '>= 50K Ultra Block',
    subtitle: 'Ridge climbs, fueling cadence & adaptive battery GPS',
    targetMeters: 52000,
    weeklyKm: 92,
    paceRange: "6'00\"–8'30\"/km",
    gpsMode: 'Adaptive Eco (0.2–0.5 Hz)',
    fuelNote: 'Fuel every 45 min · 250ml sodium/electrolytes per 5 km',
    routePreset: '50K_PLUS',
    workouts: [
      { title: 'Back-to-Back 25K+25K', distMeters: 50000, desc: 'Cumulative fatigue simulation' },
      { title: '52K Savanna Ridge Ultra', distMeters: 52000, desc: 'Relaxed auto-pause for steep hikes' },
      { title: '60K Off-Grid Expedition', distMeters: 60000, desc: 'Full offline OSM + 3D terrain mesh' },
    ],
  },
];

export const PB_TARGETS = [
  { key: '1K', label: '1K', meters: 1000 },
  { key: '5K', label: '5K', meters: 5000 },
  { key: '10K', label: '10K', meters: 10000 },
  { key: '20K', label: '20K', meters: 20000 },
  { key: 'HALF', label: 'Half (21.1K)', meters: 21097 },
  { key: 'MARATHON', label: 'Marathon (42.2K)', meters: 42195 },
  { key: '50K', label: '50K Ultra', meters: 50000 },
];

export function categorizeDistance(distanceMeters) {
  const d = Math.max(0, Number(distanceMeters) || 0);
  if (d >= 50000) {
    return {
      id: '50K_PLUS',
      shortLabel: '50K+',
      label: '>= 50K Ultra',
      targetMeters: 50000,
      zone: 'Ultra Endurance',
      accent: '#A78BFA',
      isPrep: false,
    };
  }
  if (d >= 20000) {
    return {
      id: '20K',
      shortLabel: '20K',
      label: '20K Endurance',
      targetMeters: 20000,
      zone: 'Long Endurance',
      accent: '#FF5722',
      isPrep: false,
    };
  }
  if (d >= 10000) {
    return {
      id: '10K',
      shortLabel: '10K',
      label: '10K Tempo',
      targetMeters: 10000,
      zone: 'Threshold & Tempo',
      accent: '#2CE5C2',
      isPrep: false,
    };
  }
  return {
    id: '5K',
    shortLabel: '5K',
    label: d >= 5000 ? '5K Rhythm' : '5K Prep (<5K)',
    targetMeters: 5000,
    zone: 'Speed & Rhythm',
    accent: '#D7FF2F',
    isPrep: d < 5000,
  };
}

export function getTierMeta(tierId) {
  return DISTANCE_TIERS.find((t) => t.id === tierId) || DISTANCE_TIERS[0];
}

export function paceToSpeedMps(paceSecPerKm) {
  if (!Number.isFinite(paceSecPerKm) || paceSecPerKm <= 0) return 0;
  return 1000 / paceSecPerKm;
}

export function speedMpsToPace(speedMps) {
  if (!Number.isFinite(speedMps) || speedMps < 0.25) return null;
  return 1000 / speedMps;
}

export function formatPace(paceSecPerKm) {
  if (!Number.isFinite(paceSecPerKm) || paceSecPerKm <= 0 || paceSecPerKm > 3599) return "--'--\"";
  const rounded = Math.round(paceSecPerKm);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}'${String(secs).padStart(2, '0')}"`;
}

export function formatDuration(totalSec) {
  const s = Math.max(0, Math.round(Number(totalSec) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDistanceKm(meters, decimals = 2) {
  return (Math.max(0, Number(meters) || 0) / 1000).toFixed(decimals);
}

export function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computeSplits(trackPoints) {
  if (!Array.isArray(trackPoints) || trackPoints.length < 2) return [];
  const splits = [];
  let kmIndex = 1;
  let splitStartDist = 0;
  let splitStartTime = trackPoints[0].moving_sec || 0;
  let splitStartAlt = trackPoints[0].alt_m || 0;

  for (let i = 1; i < trackPoints.length; i++) {
    const p = trackPoints[i];
    const dist = p.cum_dist_m || 0;
    const moving = p.moving_sec || 0;
    if (dist >= kmIndex * 1000) {
      const segDist = dist - splitStartDist;
      const segTime = Math.max(1, moving - splitStartTime);
      const pace = (segTime / segDist) * 1000;
      splits.push({
        km: kmIndex,
        distance_m: Math.round(segDist),
        duration_sec: Math.round(segTime),
        pace_sec_km: Math.round(pace),
        elev_diff_m: Math.round((p.alt_m || 0) - splitStartAlt),
      });
      splitStartDist = dist;
      splitStartTime = moving;
      splitStartAlt = p.alt_m || 0;
      kmIndex += 1;
    }
  }
  // Trailing partial split (> 150m)
  const last = trackPoints[trackPoints.length - 1];
  const remDist = (last.cum_dist_m || 0) - splitStartDist;
  if (remDist >= 150) {
    const remTime = Math.max(1, (last.moving_sec || 0) - splitStartTime);
    splits.push({
      km: Number((last.cum_dist_m / 1000).toFixed(2)),
      distance_m: Math.round(remDist),
      duration_sec: Math.round(remTime),
      pace_sec_km: Math.round((remTime / remDist) * 1000),
      elev_diff_m: Math.round((last.alt_m || 0) - splitStartAlt),
      partial: true,
    });
  }
  return splits;
}

/**
 * Two-pointer sliding-window best-effort PB detector.
 * Computes the fastest contiguous distance slice inside any run — 100% offline.
 */
export function detectPersonalBests(trackPoints, existingPBs = {}) {
  if (!Array.isArray(trackPoints) || trackPoints.length < 2) return [];
  const totalDist = trackPoints[trackPoints.length - 1].cum_dist_m || 0;
  const newPBs = [];

  for (const target of PB_TARGETS) {
    if (totalDist < target.meters) continue;
    let bestSec = Infinity;
    let left = 0;

    for (let right = 1; right < trackPoints.length; right++) {
      while (
        left < right - 1 &&
        (trackPoints[right].cum_dist_m - trackPoints[left + 1].cum_dist_m) >= target.meters
      ) {
        left += 1;
      }
      const spanDist = trackPoints[right].cum_dist_m - trackPoints[left].cum_dist_m;
      if (spanDist >= target.meters) {
        const spanTime = trackPoints[right].moving_sec - trackPoints[left].moving_sec;
        // Linearly interpolate exact crossing duration for accurate PB timing
        const normalized = (spanTime * target.meters) / spanDist;
        if (normalized > 0 && normalized < bestSec) {
          bestSec = normalized;
        }
      }
    }

    if (Number.isFinite(bestSec)) {
      const rounded = Math.round(bestSec);
      const prev = existingPBs[target.key];
      const prevSec = prev ? Number(prev.duration_sec) : null;
      if (prevSec === null || rounded < prevSec) {
        newPBs.push({
          category: target.key,
          label: target.label,
          duration_sec: rounded,
          prev_duration_sec: prevSec,
          delta_sec: prevSec !== null ? prevSec - rounded : null,
        });
      }
    }
  }
  return newPBs;
}

/**
 * Pace-Autonomous State Machine
 * States: IDLE | ARMED | RECORDING | AUTO_PAUSED | MANUAL_PAUSED | AUTO_STOP_COUNTDOWN | FINISHED_DRAFT
 */
export class PaceAutoController {
  constructor(options = {}) {
    this.config = {
      startPaceSec: options.startPaceSec ?? 570,     // <= 9:30 /km starts
      startHoldSec: options.startHoldSec ?? 3,
      pausePaceSec: options.pausePaceSec ?? 900,     // > 15:00 /km pauses
      pauseHoldSec: options.pauseHoldSec ?? 4,
      resumePaceSec: options.resumePaceSec ?? 660,   // <= 11:00 /km resumes
      resumeHoldSec: options.resumeHoldSec ?? 2,
      stopSpeedMps: options.stopSpeedMps ?? 0.5,     // stationary / slow walk
      stopCooldownSec: options.stopCooldownSec ?? 180,
      graceCountdownSec: options.graceCountdownSec ?? 15,
      emaAlpha: options.emaAlpha ?? 0.42,
    };
    this.reset();
  }

  setConfig(partial = {}) {
    this.config = { ...this.config, ...partial };
  }

  reset() {
    this.state = 'IDLE';
    this.emaSpeedMps = 0;
    this.startTimer = 0;
    this.pauseTimer = 0;
    this.resumeTimer = 0;
    this.tunnelGuardTimer = 0;
    this.stationaryTimer = 0;
    this.countdownRemaining = 0;
    this.movingTimeSec = 0;
    this.elapsedTimeSec = 0;
    this.pausedTimeSec = 0;
    this.startMode = 'manual';
    this.stopMode = 'manual';
    this.lastEvent = null;
    this.ringBuffer = [];
  }

  arm() {
    this.reset();
    this.state = 'ARMED';
    this.lastEvent = { type: 'ARMED', msg: 'Waiting for running pace to auto-start' };
    return this.snapshot();
  }

  manualStart() {
    if (this.state === 'IDLE' || this.state === 'ARMED' || this.state === 'FINISHED_DRAFT') {
      if (this.state === 'FINISHED_DRAFT') this.reset();
      this.state = 'RECORDING';
      this.startMode = 'manual';
      this.lastEvent = { type: 'STARTED', msg: 'Run started manually' };
    } else if (this.state === 'MANUAL_PAUSED' || this.state === 'AUTO_PAUSED' || this.state === 'AUTO_STOP_COUNTDOWN') {
      this.resume();
    }
    return this.snapshot();
  }

  manualPause() {
    if (this.state === 'RECORDING') {
      this.state = 'MANUAL_PAUSED';
      this.pauseTimer = 0;
      this.resumeTimer = 0;
      this.lastEvent = { type: 'PAUSED', msg: 'Paused manually' };
    }
    return this.snapshot();
  }

  resume() {
    if (this.state === 'MANUAL_PAUSED' || this.state === 'AUTO_PAUSED' || this.state === 'AUTO_STOP_COUNTDOWN') {
      this.state = 'RECORDING';
      this.stationaryTimer = 0;
      this.countdownRemaining = 0;
      this.pauseTimer = 0;
      this.resumeTimer = 0;
      this.lastEvent = { type: 'RESUMED', msg: 'Keep moving — run resumed' };
    }
    return this.snapshot();
  }

  cancelAutoStop() {
    if (this.state === 'AUTO_STOP_COUNTDOWN') {
      this.state = 'AUTO_PAUSED';
      this.stationaryTimer = 0;
      this.countdownRemaining = 0;
      this.lastEvent = { type: 'AUTO_STOP_CANCELED', msg: 'Auto-stop canceled — still paused' };
    }
    return this.snapshot();
  }

  manualFinish() {
    if (this.state === 'IDLE') return this.snapshot();
    this.state = 'FINISHED_DRAFT';
    this.stopMode = 'manual';
    this.countdownRemaining = 0;
    this.lastEvent = { type: 'FINISHED_DRAFT', msg: 'Committed locally as draft (zero data loss)' };
    return this.snapshot();
  }

  step(dtSec, rawSpeedMps, sample = null, wearable = null) {
    const dt = Math.max(0.05, Number(dtSec) || 0.25);
    const speed = Math.max(0, Number(rawSpeedMps) || 0);
    // Smooth instantaneous speed with EMA to resist GPS jitter
    this.emaSpeedMps = this.emaSpeedMps === 0
      ? speed
      : this.config.emaAlpha * speed + (1 - this.config.emaAlpha) * this.emaSpeedMps;
    if (speed === 0 && this.emaSpeedMps < 0.12) this.emaSpeedMps = 0;

    const emaPace = speedMpsToPace(this.emaSpeedMps);
    const startSpeedThreshold = paceToSpeedMps(this.config.startPaceSec);
    const pauseSpeedThreshold = paceToSpeedMps(this.config.pausePaceSec);
    const resumeSpeedThreshold = paceToSpeedMps(this.config.resumePaceSec);
    const hasWearable = Boolean(wearable && wearable.connected);
    const cadSpm = hasWearable ? (Number(wearable.cadenceSpm) || 0) : 0;
    const tunnelGuardActive = hasWearable && wearable.tunnelGuardOn !== false;

    this.lastEvent = null;

    if (this.state === 'ARMED') {
      if (sample) {
        this.ringBuffer.push({ ...sample, dt });
        if (this.ringBuffer.length > 8) this.ringBuffer.shift();
      }
      const cadenceAssistedStart = hasWearable && cadSpm >= 152 && speed >= 1.35;
      if (this.emaSpeedMps >= startSpeedThreshold || cadenceAssistedStart) {
        this.startTimer += dt;
        if (this.startTimer >= this.config.startHoldSec) {
          this.state = 'RECORDING';
          this.startMode = cadenceAssistedStart && this.emaSpeedMps < startSpeedThreshold
            ? 'auto_pace_wearable'
            : hasWearable
              ? 'auto_pace_wearable'
              : 'auto_pace';
          this.movingTimeSec = Math.min(this.config.startHoldSec, 3);
          this.elapsedTimeSec = this.movingTimeSec;
          this.startTimer = 0;
          this.tunnelGuardTimer = 0;
          this.lastEvent = {
            type: 'AUTO_STARTED',
            msg: hasWearable
              ? `Auto-started at ${formatPace(emaPace)}/km · ${cadSpm} spm`
              : `Auto-started at ${formatPace(emaPace)}/km`,
            ringBuffer: [...this.ringBuffer],
          };
          this.ringBuffer = [];
        }
      } else {
        this.startTimer = Math.max(0, this.startTimer - dt * 0.5);
      }
      return this.snapshot();
    }

    if (this.state === 'RECORDING') {
      this.elapsedTimeSec += dt;
      if (this.emaSpeedMps < pauseSpeedThreshold) {
        // Tunnel / canopy anti-false-pause guard powered by wearable wrist cadence
        if (tunnelGuardActive && cadSpm >= 145 && this.tunnelGuardTimer < 10) {
          this.tunnelGuardTimer += dt;
          this.pauseTimer = 0;
          this.movingTimeSec += dt;
          return this.snapshot();
        }
        this.pauseTimer += dt;
        // Freeze moving time progression while waiting for confirmation only if nearly stopped
        if (this.emaSpeedMps >= this.config.stopSpeedMps) {
          this.movingTimeSec += dt;
        }
        if (this.pauseTimer >= this.config.pauseHoldSec) {
          this.state = 'AUTO_PAUSED';
          this.stationaryTimer = this.pauseTimer;
          this.pauseTimer = 0;
          this.resumeTimer = 0;
          this.tunnelGuardTimer = 0;
          this.lastEvent = { type: 'AUTO_PAUSED', msg: 'Auto-paused (pace dropped)' };
        }
      } else {
        this.pauseTimer = 0;
        this.tunnelGuardTimer = 0;
        this.movingTimeSec += dt;
      }
      return this.snapshot();
    }

    if (this.state === 'MANUAL_PAUSED') {
      this.elapsedTimeSec += dt;
      this.pausedTimeSec += dt;
      return this.snapshot();
    }

    if (this.state === 'AUTO_PAUSED') {
      this.elapsedTimeSec += dt;
      this.pausedTimeSec += dt;
      if (this.emaSpeedMps >= resumeSpeedThreshold) {
        this.resumeTimer += dt;
        this.stationaryTimer = 0;
        if (this.resumeTimer >= this.config.resumeHoldSec) {
          this.state = 'RECORDING';
          this.resumeTimer = 0;
          this.movingTimeSec += dt;
          this.lastEvent = { type: 'AUTO_RESUMED', msg: `Auto-resumed at ${formatPace(emaPace)}/km` };
        }
      } else {
        this.resumeTimer = 0;
        if (this.emaSpeedMps < this.config.stopSpeedMps) {
          this.stationaryTimer += dt;
          if (this.stationaryTimer >= this.config.stopCooldownSec) {
            this.state = 'AUTO_STOP_COUNTDOWN';
            this.countdownRemaining = this.config.graceCountdownSec;
            this.lastEvent = {
              type: 'AUTO_STOP_COUNTDOWN',
              msg: `No movement detected — finishing in ${Math.ceil(this.countdownRemaining)}s`,
            };
          }
        } else {
          this.stationaryTimer = Math.max(0, this.stationaryTimer - dt * 0.25);
        }
      }
      return this.snapshot();
    }

    if (this.state === 'AUTO_STOP_COUNTDOWN') {
      this.elapsedTimeSec += dt;
      this.pausedTimeSec += dt;
      if (this.emaSpeedMps >= resumeSpeedThreshold) {
        this.state = 'RECORDING';
        this.countdownRemaining = 0;
        this.stationaryTimer = 0;
        this.movingTimeSec += dt;
        this.lastEvent = { type: 'AUTO_RESUMED', msg: 'Auto-stop canceled — you are moving!' };
      } else {
        this.countdownRemaining = Math.max(0, this.countdownRemaining - dt);
        if (this.countdownRemaining <= 0) {
          this.state = 'FINISHED_DRAFT';
          this.stopMode = 'auto_pace_countdown';
          this.lastEvent = {
            type: 'AUTO_STOPPED_DRAFT',
            msg: 'Smart Auto-Stop trimmed stationary tail & saved draft',
          };
        }
      }
      return this.snapshot();
    }

    return this.snapshot();
  }

  snapshot() {
    return {
      state: this.state,
      emaSpeedMps: this.emaSpeedMps,
      emaPaceSecKm: speedMpsToPace(this.emaSpeedMps),
      movingTimeSec: this.movingTimeSec,
      elapsedTimeSec: this.elapsedTimeSec,
      pausedTimeSec: this.pausedTimeSec,
      startTimer: this.startTimer,
      startHoldSec: this.config.startHoldSec,
      stationaryTimer: this.stationaryTimer,
      stopCooldownSec: this.config.stopCooldownSec,
      countdownRemaining: this.countdownRemaining,
      graceCountdownSec: this.config.graceCountdownSec,
      startMode: this.startMode,
      stopMode: this.stopMode,
      lastEvent: this.lastEvent,
    };
  }
}

/**
 * Generate scenic realistic GPS loops anchored around real OpenStreetMap coordinates
 * (Lombok / Mataram coast-to-hills terrain for awesome 3D elevation profiles!)
 */
export function generatePresetRoute(tierId = '5K') {
  const specs = {
    '5K': { centerLat: -8.5832, centerLng: 116.1055, radiusLat: 0.0068, radiusLng: 0.0074, baseAlt: 24, ridgeAmp: 38, distM: 5050, points: 72, paceSec: 278 },
    '10K': { centerLat: -8.5540, centerLng: 116.0820, radiusLat: 0.0128, radiusLng: 0.0138, baseAlt: 18, ridgeAmp: 120, distM: 10180, points: 100, paceSec: 294 },
    '20K': { centerLat: -8.5220, centerLng: 116.0780, radiusLat: 0.0235, radiusLng: 0.0252, baseAlt: 14, ridgeAmp: 265, distM: 20420, points: 130, paceSec: 322 },
    '50K_PLUS': { centerLat: -8.4150, centerLng: 116.4150, radiusLat: 0.0480, radiusLng: 0.0560, baseAlt: 620, ridgeAmp: 920, distM: 52180, points: 170, paceSec: 374 },
  };
  const cfg = specs[tierId] || specs['5K'];
  const pts = [];
  let cumDist = 0;
  let movingSec = 0;

  for (let i = 0; i < cfg.points; i++) {
    const t = i / (cfg.points - 1);
    const theta = t * Math.PI * 2;
    const harmonic = 1 + 0.16 * Math.sin(theta * 3) + 0.09 * Math.cos(theta * 5);
    const lat = cfg.centerLat + Math.sin(theta) * cfg.radiusLat * harmonic;
    const lng = cfg.centerLng + Math.cos(theta) * cfg.radiusLng * harmonic;
    const alt = Math.round(
      cfg.baseAlt +
      cfg.ridgeAmp * (0.5 + 0.5 * Math.sin(theta * 2 - 0.6)) +
      (cfg.ridgeAmp * 0.22) * Math.sin(theta * 7)
    );
    const localPace = cfg.paceSec * (1 + 0.12 * Math.sin(theta * 4));
    if (i > 0) {
      cumDist = (cfg.distM * i) / (cfg.points - 1);
      movingSec += ((cfg.distM / (cfg.points - 1)) / 1000) * localPace;
    }
    pts.push({
      seq: i,
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      alt_m: alt,
      cum_dist_m: Math.round(cumDist),
      moving_sec: Math.round(movingSec),
      pace_sec_km: Math.round(localPace),
      speed_mps: Number((1000 / localPace).toFixed(2)),
    });
  }
  return pts;
}
