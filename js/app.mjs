/**
 * Vibrun v1 — Main Mobile PWA Application Controller
 */
import {
  TRAINING_PROGRAMS,
  PB_TARGETS,
  categorizeDistance,
  getTierMeta,
  formatPace,
  formatDuration,
  formatDistanceKm,
  haversineMeters,
  computeSplits,
  detectPersonalBests,
  speedMpsToPace,
  PaceAutoController,
  generatePresetRoute,
} from './core-engine.mjs';
import { localDB } from './db.mjs';
import { VibrunMap3D } from './map3d.mjs';
import { VibrunCamera } from './camera.mjs';
import {
  SUPPORTED_WEARABLES,
  HR_ZONES,
  WearableManager,
} from './wearable.mjs';
import {
  MobileInstallManager,
  renderQrToCanvas,
} from './install.mjs';

const state = {
  activeTab: 'run',
  selectedTier: '5K',
  simulatedOffline: false,
  fastDemoMode: true,
  realGpsEnabled: false,
  gpsWatchId: null,
  lastRealGpsSpeedMps: 0,
  lastRealGpsAtMs: 0,
  autoSyncTickCounter: 0,

  // Active run telemetry
  simSpeedMps: 0,
  simTickTimer: null,
  walTickCounter: 0,
  presetRoute: generatePresetRoute('5K'),
  trackPoints: [],
  cumDistMeters: 0,
  elevGainM: 0,
  runMedia: [],
  activePlanTitle: null,
  runStartedAtIso: null,
  lastSplitKmNotified: 0,
  lastUphillDelta: 0,

  // Data caches
  runs: [],
  trash: [],
  pbs: {},
  posts: [],
  runners: [],
  clubs: [],
  pendingDraft: null,
  outboxCount: 0,

  // UI filters & composers
  trainFilter: 'ALL',
  feedFilter: 'ALL',
  crewFilter: 'ALL',
  composerTier: '5K',
  composerMedia: [],
  cameraTarget: 'run', // 'run' | 'review' | 'composer'
};

const paceCtrl = new PaceAutoController({
  startPaceSec: 570,
  startHoldSec: 2,
  pausePaceSec: 900,
  pauseHoldSec: 3,
  resumePaceSec: 660,
  resumeHoldSec: 1.5,
  stopSpeedMps: 0.5,
  stopCooldownSec: 5,
  graceCountdownSec: 8,
});

let runMap = null;
let reviewMap = null;
let camera = null;
const wearable = new WearableManager({
  onUpdate: () => renderWearableUI(),
  onHaptic: ({ label, deviceName }) => {
    toast(`⌚ ${deviceName} buzz: ${label}`);
    renderWearableUI();
  },
});
const installer = new MobileInstallManager({
  onChange: () => renderInstallUI(),
});
let installBannerDismissed = false;
let currentInstallUrl = '';

function $(id) {
  return document.getElementById(id);
}

function toast(msg) {
  const stack = $('toastStack');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 2900);
}

function isOnline() {
  return navigator.onLine && !state.simulatedOffline;
}

function applyAutoConfigForTier(tierId) {
  const meta = getTierMeta(tierId);
  paceCtrl.setConfig({
    startPaceSec: meta.defaultStartPaceSec,
    startHoldSec: state.fastDemoMode ? 2 : 3,
    pauseHoldSec: state.fastDemoMode ? 3 : 4,
    stopCooldownSec: state.fastDemoMode ? 5 : 180,
    graceCountdownSec: state.fastDemoMode ? 8 : 15,
  });
}

async function init() {
  await registerServiceWorker();
  await localDB.seedIfEmpty();
  await loadLocalState();

  initMaps();
  initCamera();
  bindEvents();
  startSimLoop();

  // Restore previously paired wearable & attempt silent native/Web BLE reconnect
  const savedWearable = await localDB.getPairedWearable();
  if (savedWearable) {
    await wearable.tryReconnectSaved(savedWearable);
  }

  // Check if offline draft/active session survived a page close/crash
  await checkCrashRecovery();

  // Try silent bootstrap sync from server.py if online
  if (isOnline()) {
    await trySyncFromServer();
  }

  renderAll();
  renderWearableUI();
  renderInstallUI();
  updateOnlineUI();
}

async function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    try {
      await navigator.serviceWorker.register('./sw.js', { scope: './' });
    } catch (_err) {
      // Non-fatal in insecure or restricted previews
    }
  }
}

async function loadLocalState() {
  state.runs = (await localDB.getAll('runs')).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  state.trash = await localDB.getAll('trash');
  const pbArr = await localDB.getAll('pbs');
  state.pbs = {};
  for (const p of pbArr) state.pbs[p.category] = p;
  state.posts = (await localDB.getAll('posts')).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  state.runners = await localDB.getAll('runners');
  state.clubs = await localDB.getAll('clubs');
  state.outboxCount = (await localDB.getPendingOutbox()).length;
}

function initMaps() {
  runMap = new VibrunMap3D($('runMapContainer'), {
    is3D: true,
    onModeChange: (mode, note) => {
      $('btnMapMode').textContent = mode === 'osm' ? 'OSM Live' : '3D Mesh';
      if (note) toast(note);
    },
  });
  runMap.setRoute(state.presetRoute, []);
  // Attempt OSM Live gracefully when online + MapLibre loaded
  setTimeout(() => {
    if (isOnline() && window.maplibregl) {
      runMap.switchMode('osm');
    } else {
      runMap.switchMode('mesh');
    }
  }, 500);
}

function initCamera() {
  camera = new VibrunCamera({
    modal: $('cameraModal'),
    videoEl: $('cameraVideo'),
    canvasEl: $('cameraCanvas'),
    overlayPreview: $('camOverlayPreview'),
    recTimerEl: $('camRecTimer'),
    statusEl: $('camStatus'),
    shutterBtn: $('camShutterBtn'),
    onCapture: handleMediaCapture,
  });
}

function handleMediaCapture(capture) {
  if (state.cameraTarget === 'run') {
    const lastPt = state.trackPoints[state.trackPoints.length - 1] || state.presetRoute[0];
    capture.lat = lastPt?.lat ?? null;
    capture.lng = lastPt?.lng ?? null;
    capture.alt_m = lastPt?.alt_m ?? null;
    capture.distance_m = state.cumDistMeters;
    state.runMedia.push(capture);
    renderMidMediaStrip();
    refreshRunMapPins();
    toast(`${capture.type === 'VIDEO' ? 'Video clip' : 'Photo'} captured — GPS active!`);
  } else if (state.cameraTarget === 'review' && state.pendingDraft) {
    state.pendingDraft.media = state.pendingDraft.media || [];
    state.pendingDraft.media.push(capture);
    localDB.saveActiveDraft(state.pendingDraft);
    renderReviewModal();
    toast(`Victory ${capture.type === 'VIDEO' ? 'video' : 'photo'} attached to draft`);
  } else if (state.cameraTarget === 'composer') {
    state.composerMedia.push(capture);
    renderComposerMedia();
    toast(`${capture.type === 'VIDEO' ? 'Video' : 'Photo'} added to post`);
  }
}

async function checkCrashRecovery() {
  const draft = await localDB.getActiveDraft();
  if (draft) {
    if (draft.is_pb) {
    wearable.triggerWristHaptic('pb', `NEW ${draft.new_pbs[0].label} PB!`);
  }
  state.pendingDraft = draft;
  wearable.resetRunStats();
  state.lastSplitKmNotified = 0;
    showRecoveryBanner(draft);
    return;
  }
  const active = await localDB.getActiveSession();
  if (active && active.cumDistMeters > 20) {
    const recoveredDraft = buildDraftFromTrack(active.trackPoints || [], active.media || [], 'manual', 'recovered');
    state.pendingDraft = recoveredDraft;
    await localDB.saveActiveDraft(recoveredDraft);
    await localDB.clearActiveSession();
    showRecoveryBanner(recoveredDraft);
    toast('Crash recovery saved your unfinished run!');
  }
}

function showRecoveryBanner(draft) {
  $('recoveryTitle').textContent = draft.new_pbs?.length
    ? `Unsaved Draft · NEW ${draft.new_pbs[0].label} PB!`
    : 'Recovered Unsaved Draft';
  $('recoverySub').textContent = `${formatDistanceKm(draft.distance_meters)} km · ${formatPace(draft.avg_pace_sec_km)}/km stored safely offline`;
  $('recoveryBanner').classList.remove('hidden');
}

function hideRecoveryBanner() {
  $('recoveryBanner').classList.add('hidden');
}

function startSimLoop() {
  if (state.simTickTimer) clearInterval(state.simTickTimer);
  state.simTickTimer = setInterval(() => tickEngine(0.25), 250);
}

function tickEngine(dtSec) {
  let speed = state.simSpeedMps;
  if (state.realGpsEnabled) {
    // Decay stale GPS speed to 0 after 3.5s without fresh movement fix
    speed = Date.now() - state.lastRealGpsAtMs < 3500 ? state.lastRealGpsSpeedMps : 0;
  }
  const currentPts = state.trackPoints;
  const lastIdx = currentPts.length;
  const presetPt = state.presetRoute[Math.min(lastIdx, state.presetRoute.length - 1)];

  const snap = paceCtrl.step(dtSec, speed, presetPt, wearable.snapshot());
  const ev = snap.lastEvent;

  // Step wearable heart rate & cadence telemetry (works in both Sim & GPS: Live!)
  wearable.stepTelemetry(dtSec, speed, snap.state, state.lastUphillDelta);
  state.lastUphillDelta = 0;

  // Periodic background wearable sync every ~15s while recording
  if (snap.state === 'RECORDING' && wearable.connected) {
    state.autoSyncTickCounter += 1;
    if (state.autoSyncTickCounter % 60 === 0) {
      wearable.syncWearableData().then(async (res) => {
        if (res.ok) {
          await localDB.savePairedWearable(wearable.getPairedRecord());
        }
      });
    }
  }

  // Wrist haptic cue every 1 km split
  const currentKm = Math.floor(state.cumDistMeters / 1000);
  if (snap.state === 'RECORDING' && currentKm > state.lastSplitKmNotified) {
    state.lastSplitKmNotified = currentKm;
    wearable.triggerWristHaptic('split', `KM ${currentKm} Split`);
  }

  if (ev) {
    toast(ev.msg);
    if (ev.type === 'AUTO_STARTED') {
      state.runStartedAtIso = new Date().toISOString();
      state.lastSplitKmNotified = 0;
      state.autoSyncTickCounter = 0;
      wearable.resetRunStats();
      wearable.triggerWristHaptic('start', 'Auto-Started');
      if (!state.realGpsEnabled && state.trackPoints.length === 0 && ev.ringBuffer?.length) {
        const opening = Math.max(8, Math.round(speed * 2));
        appendSimulatedStep(opening, speed, snap.movingTimeSec);
      }
    } else if (ev.type === 'AUTO_PAUSED') {
      wearable.triggerWristHaptic('pause', 'Auto-Paused');
    } else if (ev.type === 'AUTO_STOP_COUNTDOWN') {
      wearable.triggerWristHaptic('stop', 'Auto-Stop Countdown');
      $('autoStopModal').classList.add('open');
    } else if (ev.type === 'AUTO_RESUMED') {
      wearable.triggerWristHaptic('start', 'Resumed');
      $('autoStopModal').classList.remove('open');
    } else if (ev.type === 'AUTO_STOPPED_DRAFT') {
      wearable.triggerWristHaptic('stop', 'Run Saved Draft');
      $('autoStopModal').classList.remove('open');
      finalizeRunAsDraft('auto_pace_countdown');
      return;
    }
  }

  if (snap.state === 'AUTO_STOP_COUNTDOWN') {
    $('autoStopNumber').textContent = String(Math.max(0, Math.ceil(snap.countdownRemaining)));
  }

  if (!state.realGpsEnabled && snap.state === 'RECORDING' && speed >= 0.4) {
    appendSimulatedStep(speed * dtSec, speed, snap.movingTimeSec);
    state.walTickCounter += 1;
    if (state.walTickCounter % 8 === 0) {
      persistActiveSessionCheckpoint();
    }
  }

  renderTelemetryUI(snap);
  if (wearable.connected) renderWearableUI();
}

function appendSimulatedStep(distDeltaM, speedMps, movingSec) {
  state.cumDistMeters += distDeltaM;
  const progress = Math.min(0.999, state.cumDistMeters / Math.max(5000, getTierMeta(state.selectedTier).targetMeters));
  const pIdx = Math.floor(progress * (state.presetRoute.length - 1));
  const ref = state.presetRoute[pIdx] || state.presetRoute[0];
  const prev = state.trackPoints[state.trackPoints.length - 1];
  const alt = ref.alt_m;
  if (prev && alt > prev.alt_m) {
    state.lastUphillDelta = alt - prev.alt_m;
    state.elevGainM += state.lastUphillDelta;
  }

  state.trackPoints.push({
    seq: state.trackPoints.length,
    lat: ref.lat,
    lng: ref.lng,
    alt_m: alt,
    cum_dist_m: Math.round(state.cumDistMeters),
    moving_sec: Number(movingSec.toFixed(1)),
    pace_sec_km: Math.round(speedMpsToPace(speedMps) || 300),
    speed_mps: Number(speedMps.toFixed(2)),
  });

  if (state.trackPoints.length >= 2) {
    runMap.setRoute(state.trackPoints, buildRunPins());
  }
}

function buildRunPins() {
  return state.runMedia
    .filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng))
    .map((m) => ({ type: m.type, label: m.label, lat: m.lat, lng: m.lng, alt_m: m.alt_m }));
}

function refreshRunMapPins() {
  const pts = state.trackPoints.length >= 2 ? state.trackPoints : state.presetRoute;
  runMap.setRoute(pts, buildRunPins());
}

async function persistActiveSessionCheckpoint() {
  if (paceCtrl.state === 'IDLE') return;
  await localDB.saveActiveSession({
    state: paceCtrl.state,
    cumDistMeters: state.cumDistMeters,
    elevGainM: state.elevGainM,
    trackPoints: state.trackPoints.slice(-400),
    media: state.runMedia,
    updatedAt: new Date().toISOString(),
  });
}

function buildDraftFromTrack(trackPoints, media, startMode, stopMode) {
  const pts = trackPoints.length >= 2 ? trackPoints : state.presetRoute.slice(0, 12);
  const distM = state.cumDistMeters || (pts[pts.length - 1]?.cum_dist_m || 0);
  const movingSec = Math.max(
    1,
    Math.round(paceCtrl.movingTimeSec || pts[pts.length - 1]?.moving_sec || 60)
  );
  const elapsedSec = Math.max(movingSec, Math.round(paceCtrl.elapsedTimeSec || movingSec));
  const pausedSec = Math.max(0, elapsedSec - movingSec);
  const avgPace = distM > 50 ? (movingSec / distM) * 1000 : 0;
  const cat = categorizeDistance(distM);
  const splits = computeSplits(pts);
  const newPBs = detectPersonalBests(pts, state.pbs);
  const wearSummary = wearable.getRunWearableSummary();

  return {
    id: `draft-${Date.now()}`,
    client_run_id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: state.activePlanTitle || `${cat.shortLabel} Run Session`,
    distance_category: cat.id,
    category_label: cat.label,
    distance_meters: Math.round(distM),
    moving_time_sec: movingSec,
    elapsed_time_sec: elapsedSec,
    paused_time_sec: pausedSec,
    avg_pace_sec_km: Math.round(avgPace),
    elevation_gain_m: Math.round(state.elevGainM),
    start_mode: startMode || paceCtrl.startMode,
    stop_mode: stopMode || paceCtrl.stopMode,
    wearable_name: wearSummary?.wearable_name || null,
    avg_hr_bpm: wearSummary?.avg_hr_bpm || null,
    max_hr_bpm: wearSummary?.max_hr_bpm || null,
    avg_cadence_spm: wearSummary?.avg_cadence_spm || null,
    dominant_hr_zone: wearSummary?.dominant_hr_zone || null,
    is_pb: newPBs.length > 0,
    new_pbs: newPBs,
    splits,
    track: pts,
    media: [...media],
    created_at: new Date().toISOString(),
  };
}

async function finalizeRunAsDraft(stopMode = 'manual') {
  if (state.cumDistMeters < 10 && state.trackPoints.length < 2) {
    toast('Move a little first (or tap +1 KM Split) before finishing.');
    return;
  }
  const draft = buildDraftFromTrack(state.trackPoints, state.runMedia, paceCtrl.startMode, stopMode);
  if (draft.is_pb) {
    wearable.triggerWristHaptic('pb', `NEW ${draft.new_pbs[0].label} PB!`);
  }
  state.pendingDraft = draft;
  wearable.resetRunStats();
  state.lastSplitKmNotified = 0;

  // ATOMIC LOCAL COMMIT — zero data loss even if tab closes right now
  await localDB.saveActiveDraft(draft);
  await localDB.clearActiveSession();

  // Reset live engine cleanly
  paceCtrl.reset();
  state.simSpeedMps = 0;
  $('paceSlider').value = '0';
  state.trackPoints = [];
  state.cumDistMeters = 0;
  state.elevGainM = 0;
  state.runMedia = [];
  state.activePlanTitle = null;
  renderMidMediaStrip();
  showRecoveryBanner(draft);
  renderReviewModal();
  $('reviewModal').classList.add('open');
  toast('Run committed locally as Draft — safe to close anytime!');
}

function renderTelemetryUI(snap = paceCtrl.snapshot()) {
  const cat = categorizeDistance(state.cumDistMeters);
  $('activeCategoryLabel').textContent = cat.label;
  $('metricDist').textContent = formatDistanceKm(state.cumDistMeters);
  $('metricPace').textContent = snap.emaPaceSecKm ? `${formatPace(snap.emaPaceSecKm)}` : "--'--\"";
  $('metricTime').textContent = formatDuration(snap.movingTimeSec);
  $('metricElev').textContent = `+${Math.round(state.elevGainM)}m`;

  // State badge + Primary button styling
  const badge = $('runStateBadge');
  const primaryBtn = $('btnPrimaryRun');
  const pauseBtn = $('btnPauseResume');
  const finishBtn = $('btnFinishRun');

  badge.className = 'run-state-badge';
  primaryBtn.className = 'btn-primary-run';

  if (snap.state === 'IDLE') {
    badge.textContent = 'IDLE · READY';
    primaryBtn.textContent = 'ARM AUTO';
    pauseBtn.classList.add('hidden');
    finishBtn.classList.add('hidden');
  } else if (snap.state === 'ARMED') {
    const pct = Math.min(100, Math.round((snap.startTimer / snap.startHoldSec) * 100));
    badge.classList.add('armed');
    badge.textContent = pct > 0 ? `AUTO-START ${pct}%` : 'ARMED · WAITING PACE';
    primaryBtn.classList.add('armed');
    primaryBtn.textContent = 'START NOW';
    pauseBtn.classList.add('hidden');
    finishBtn.classList.add('hidden');
  } else if (snap.state === 'RECORDING') {
    badge.classList.add('recording');
    badge.textContent = `● REC · ${cat.shortLabel}`;
    primaryBtn.classList.add('recording');
    primaryBtn.textContent = 'FINISH';
    pauseBtn.classList.remove('hidden');
    pauseBtn.textContent = 'Pause';
    finishBtn.classList.remove('hidden');
  } else if (snap.state === 'AUTO_PAUSED' || snap.state === 'MANUAL_PAUSED') {
    const cd = Math.max(0, Math.ceil(snap.stopCooldownSec - snap.stationaryTimer));
    badge.classList.add('paused');
    badge.textContent = snap.state === 'AUTO_PAUSED'
      ? `AUTO-PAUSED · STOP IN ${cd}s`
      : 'PAUSED';
    primaryBtn.classList.add('recording');
    primaryBtn.textContent = 'RESUME';
    pauseBtn.classList.remove('hidden');
    pauseBtn.textContent = 'Resume';
    finishBtn.classList.remove('hidden');
  } else if (snap.state === 'AUTO_STOP_COUNTDOWN') {
    badge.classList.add('paused');
    badge.textContent = `AUTO-STOP IN ${Math.ceil(snap.countdownRemaining)}s`;
    primaryBtn.classList.add('recording');
    primaryBtn.textContent = 'RESUME';
    finishBtn.classList.remove('hidden');
  }

  const paceTxt = state.simSpeedMps > 0.25 ? `${formatPace(speedMpsToPace(state.simSpeedMps))}/km` : 'Stopped';
  $('simPaceReadout').textContent = `${state.simSpeedMps.toFixed(1)} m/s · ${paceTxt}`;
  if (snap.state === 'ARMED') {
    $('autoPilotNote').textContent = `Armed (${getTierMeta(state.selectedTier).shortLabel}). Move pace <= ${formatPace(paceCtrl.config.startPaceSec)}/km to Auto-Start.`;
  } else if (snap.state === 'AUTO_PAUSED') {
    const rem = Math.max(0, Math.ceil(snap.stopCooldownSec - snap.stationaryTimer));
    $('autoPilotNote').textContent = `Auto-paused! Stay stopped ${rem}s more for Smart Auto-Stop countdown, or resume pace.`;
  } else if (snap.state === 'RECORDING') {
    $('autoPilotNote').textContent = `Recording smoothly. Drop to Walk/Stop to trigger instant Auto-Pause.`;
  } else {
    $('autoPilotNote').textContent = `Arm run, then slide pace <= 9'30"/km to Auto-Start.`;
  }
}

function renderMidMediaStrip() {
  const strip = $('midMediaStrip');
  if (state.runMedia.length === 0) {
    strip.classList.add('hidden');
    strip.innerHTML = '';
    return;
  }
  strip.classList.remove('hidden');
  strip.innerHTML = state.runMedia
    .map(
      (m) => `
      <div class="mid-media-thumb">
        <img src="${m.dataUrl}" alt="${m.label}" />
        <span>${m.type === 'VIDEO' ? `▶ ${m.duration_sec}s` : 'PHOTO'}</span>
      </div>`
    )
    .join('');
}

function renderReviewModal() {
  const d = state.pendingDraft;
  if (!d) return;
  $('reviewCategoryTitle').textContent = d.category_label;
  $('reviewTitleInput').value = d.title;
  $('reviewCaptionInput').value = d.is_pb
    ? `New ${d.new_pbs[0].label} PB! Auto-tracked offline with Vibrun.`
    : `Solid ${categorizeDistance(d.distance_meters).shortLabel} session on Vibrun.`;

  const pbBanner = $('reviewPbBanner');
  if (d.new_pbs && d.new_pbs.length > 0) {
    pbBanner.classList.remove('hidden');
    pbBanner.textContent = `NEW PB: ${d.new_pbs.map((p) => `${p.label} in ${formatDuration(p.duration_sec)}${p.delta_sec ? ` (-${p.delta_sec}s)` : ''}`).join(' · ')}`;
  } else {
    pbBanner.classList.add('hidden');
  }

  $('reviewMetrics').innerHTML = `
    <div><strong>${formatDistanceKm(d.distance_meters)}</strong><span>KM</span></div>
    <div><strong>${formatPace(d.avg_pace_sec_km)}</strong><span>PACE</span></div>
    <div><strong>${formatDuration(d.moving_time_sec)}</strong><span>MOVING</span></div>
    <div><strong>${d.avg_hr_bpm ? `♥${d.avg_hr_bpm}` : `+${d.elevation_gain_m}m`}</strong><span>${d.avg_hr_bpm ? `${d.dominant_hr_zone || 'HR'} · ${d.avg_cadence_spm || '--'}spm` : 'GAIN'}</span></div>
  `;

  const splits = d.splits || [];
  if (splits.length) {
    const fastest = Math.min(...splits.map((s) => s.pace_sec_km));
    const slowest = Math.max(fastest + 15, ...splits.map((s) => s.pace_sec_km));
    $('reviewSplits').innerHTML = splits
      .slice(0, 6)
      .map((s) => {
        const pct = Math.max(30, 100 - ((s.pace_sec_km - fastest) / (slowest - fastest)) * 55);
        return `
          <div class="split-bar-row">
            <span>KM ${s.km}</span>
            <div class="split-track"><div class="split-fill" style="width:${pct}%"></div></div>
            <span>${formatPace(s.pace_sec_km)}</span>
          </div>`;
      })
      .join('');
  } else {
    $('reviewSplits').innerHTML = '';
  }

  $('reviewMediaRow').innerHTML = (d.media || [])
    .map((m) => `<img src="${m.dataUrl}" alt="${m.label}" />`)
    .join('');

  setTimeout(() => {
    if (!reviewMap) {
      reviewMap = new VibrunMap3D($('reviewMapContainer'), { is3D: true });
    }
    reviewMap.setRoute(d.track || state.presetRoute, (d.media || []).filter((m) => Number.isFinite(m.lat)));
    reviewMap.switchMode('mesh');
  }, 60);
}

async function saveAndShareDraft() {
  const d = state.pendingDraft;
  if (!d) return;
  const title = $('reviewTitleInput').value.trim() || d.title;
  const body = $('reviewCaptionInput').value.trim() || 'Caught the vibe today.';
  d.title = title;
  d.sync_status = 'pending';

  // Update PBs locally
  for (const pb of d.new_pbs || []) {
    const rec = {
      category: pb.category,
      run_id: d.client_run_id,
      duration_sec: pb.duration_sec,
      achieved_at: d.created_at,
    };
    state.pbs[pb.category] = rec;
    await localDB.put('pbs', rec);
  }

  // Save Run locally
  const runRecord = { ...d, id: d.client_run_id };
  await localDB.put('runs', runRecord);
  await localDB.enqueueOutbox('RUN', d.client_run_id, {
    ...runRecord,
    track: (d.track || []).slice(0, 200),
    media_count: (d.media || []).length,
  });

  // Create linked Social Vibe Post locally
  const postRecord = {
    id: `post-${Date.now()}`,
    client_post_id: `cp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    author_name: 'You',
    author_handle: '@you.vibrun',
    author_initials: 'VR',
    author_accent: '#D7FF2F',
    post_type: 'RUN_ACTIVITY',
    category_tag: d.distance_category,
    title,
    body,
    stats: {
      distance_km: Number(formatDistanceKm(d.distance_meters)),
      pace: formatPace(d.avg_pace_sec_km),
      time: formatDuration(d.moving_time_sec),
      elev_m: d.elevation_gain_m,
      avg_hr_bpm: d.avg_hr_bpm || null,
      cadence_spm: d.avg_cadence_spm || null,
      wearable: d.wearable_name || null,
      is_pb: d.is_pb,
      pb_label: d.new_pbs?.[0]?.label || null,
    },
    media: (d.media || []).map((m) => ({
      type: m.type,
      label: m.label,
      dataUrl: m.dataUrl,
      videoUrl: m.videoUrl,
      has_overlay: m.has_overlay,
    })),
    likes_count: 0,
    liked_by_me: false,
    replies: [],
    visibility: 'public',
    sync_status: 'pending',
    created_at: new Date().toISOString(),
  };
  await localDB.put('posts', postRecord);
  await localDB.enqueueOutbox('POST', postRecord.client_post_id, postRecord);

  // Clear pending draft
  await localDB.clearActiveDraft();
  state.pendingDraft = null;
  hideRecoveryBanner();
  $('reviewModal').classList.remove('open');

  await loadLocalState();
  renderAll();
  switchTab('vibes');

  if (isOnline()) {
    await drainOutbox();
  } else {
    toast('Saved offline! Queued in Outbox until signal returns.');
  }
}

async function discardDraftToTrash() {
  const d = state.pendingDraft;
  if (!d) return;
  await localDB.put('trash', { ...d, id: d.client_run_id, deleted_at: new Date().toISOString() });
  await localDB.clearActiveDraft();
  state.pendingDraft = null;
  hideRecoveryBanner();
  $('reviewModal').classList.remove('open');
  await loadLocalState();
  renderYouTab();
  toast('Moved to 7-day recoverable local trash');
}

function generateShareCardPng() {
  const d = state.pendingDraft;
  if (!d) return;
  const canvas = $('shareCardCanvas');
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;

  ctx.fillStyle = '#090A0C';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(215, 255, 47, 0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, w - 48, h - 48);

  // Header
  ctx.fillStyle = '#D7FF2F';
  ctx.font = '800 28px system-ui, sans-serif';
  ctx.fillText('VIBRUN', 52, 86);
  ctx.fillStyle = '#8A8F99';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText(d.category_label.toUpperCase(), 52, 114);

  // Mini Route Silhouette
  const pts = d.track || state.presetRoute;
  if (pts.length > 2) {
    let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
    for (const p of pts) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lng < minLng) minLng = p.lng;
      if (p.lng > maxLng) maxLng = p.lng;
    }
    const spanX = Math.max(0.002, maxLng - minLng);
    const spanY = Math.max(0.002, maxLat - minLat);
    ctx.beginPath();
    pts.forEach((p, i) => {
      const x = 90 + ((p.lng - minLng) / spanX) * (w - 180);
      const y = 390 - ((p.lat - minLat) / spanY) * 210;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#D7FF2F';
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Hero Stats
  ctx.fillStyle = '#F4F4F0';
  ctx.font = '800 112px ui-monospace, monospace';
  ctx.fillText(formatDistanceKm(d.distance_meters), 52, 535);
  ctx.fillStyle = '#D7FF2F';
  ctx.font = '700 24px system-ui, sans-serif';
  ctx.fillText('KILOMETERS', 52, 568);

  ctx.fillStyle = '#F4F4F0';
  ctx.font = '700 32px ui-monospace, monospace';
  ctx.fillText(`${formatPace(d.avg_pace_sec_km)}/km   ${formatDuration(d.moving_time_sec)}   +${d.elevation_gain_m}m`, 52, 640);
  if (d.avg_hr_bpm) {
    ctx.fillStyle = '#FF5722';
    ctx.font = '700 18px ui-monospace, monospace';
    ctx.fillText(`♥ ${d.avg_hr_bpm} BPM (${d.dominant_hr_zone || 'Z2'}) · ${d.avg_cadence_spm || '--'} spm · ${d.wearable_name || 'Band 9 Active'}`, 52, 600);
  }

  if (d.is_pb) {
    ctx.fillStyle = '#FF5722';
    ctx.fillRect(52, 668, 220, 34);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillText(`NEW PB · ${d.new_pbs[0].label}`, 68, 691);
  }

  ctx.fillStyle = '#8A8F99';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText('Catch your stride · © OpenStreetMap', 330, 692);

  $('downloadShareCardLink').href = canvas.toDataURL('image/png');
  $('shareCardModal').classList.add('open');
}

async function trySyncFromServer() {
  try {
    const res = await fetch('./v1/bootstrap');
    if (!res.ok) return;
    const data = await res.json();
    // Merge remote posts without clobbering local-only pending posts
    const localPending = state.posts.filter((p) => p.sync_status === 'pending');
    const seen = new Set(localPending.map((p) => p.client_post_id));
    const merged = [...localPending];
    for (const rp of data.posts || []) {
      if (!seen.has(rp.client_post_id)) {
        merged.push({ ...rp, sync_status: 'synced' });
      }
    }
    if (merged.length > 0) {
      state.posts = merged.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
      await localDB.putMany('posts', state.posts);
    }
    if (data.runners?.length) {
      state.runners = data.runners;
      await localDB.putMany('runners', data.runners);
    }
    if (data.clubs?.length) {
      state.clubs = data.clubs;
      await localDB.putMany('clubs', data.clubs);
    }
    await drainOutbox();
  } catch (_err) {
    // Stay seamlessly offline
  }
}

async function drainOutbox() {
  if (!isOnline()) return;
  const pending = await localDB.getPendingOutbox();
  if (pending.length === 0) {
    state.outboxCount = 0;
    updateOnlineUI();
    return;
  }
  try {
    const res = await fetch('./v1/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: pending }),
    });
    if (!res.ok) return;
    for (const item of pending) {
      await localDB.put('sync_outbox', { ...item, status: 'synced' });
    }
    for (const p of state.posts) {
      if (p.sync_status === 'pending') {
        p.sync_status = 'synced';
        await localDB.put('posts', p);
      }
    }
    state.outboxCount = 0;
    updateOnlineUI();
    renderFeedTab();
    renderYouTab();
    toast(`Synced ${pending.length} offline item${pending.length > 1 ? 's' : ''} cleanly`);
  } catch (_err) {
    // Leave queued for next retry
  }
}

function updateOnlineUI() {
  const pill = $('offlineToggleBtn');
  const lbl = $('offlineToggleLabel');
  const chip = $('outboxChip');
  const online = isOnline();
  pill.classList.toggle('offline', !online);
  pill.classList.toggle('online', online);
  lbl.textContent = online ? 'Online' : 'Offline';
  chip.textContent = String(state.outboxCount);
  chip.classList.toggle('hidden', state.outboxCount === 0);
  if (runMap) runMap.setOfflineStatus(!online);
  $('statOutboxCount').textContent = String(state.outboxCount);
}

function renderAll() {
  renderTelemetryUI();
  renderTrainTab();
  renderFeedTab();
  renderCrewTab();
  renderYouTab();
}

function renderTrainTab() {
  const weekKm = state.runs.reduce((acc, r) => acc + (r.distance_meters || 0) / 1000, 0);
  $('weeklyVolumePill').textContent = `${weekKm.toFixed(1)} km logged`;
  const list = $('trainingList');
  const filtered = state.trainFilter === 'ALL'
    ? TRAINING_PROGRAMS
    : TRAINING_PROGRAMS.filter((p) => p.category === state.trainFilter);

  list.innerHTML = filtered
    .map((prog) => {
      const meta = getTierMeta(prog.category);
      return `
        <article class="card">
          <div class="plan-card-head">
            <h3>${prog.title}</h3>
            <span class="tier-dot-badge" style="background:${meta.accent}">${meta.shortLabel}</span>
          </div>
          <p class="muted">${prog.subtitle}</p>
          <div class="plan-meta">
            <span>Pace ${prog.paceRange}</span>
            <span>·</span>
            <span>${prog.weeklyKm} km/wk</span>
            <span>·</span>
            <span>${prog.gpsMode}</span>
          </div>
          ${prog.workouts
            .map(
              (w) => `
              <div class="workout-row">
                <div>
                  <strong>${w.title}</strong>
                  <small>${formatDistanceKm(w.distMeters, 1)} km · ${w.desc}</small>
                </div>
                <button class="btn-mini primary" data-load-tier="${prog.category}" data-load-title="${w.title}">Load</button>
              </div>`
            )
            .join('')}
        </article>`;
    })
    .join('');

  list.querySelectorAll('[data-load-tier]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tier = btn.dataset.loadTier;
      state.activePlanTitle = btn.dataset.loadTitle;
      selectTier(tier);
      switchTab('run');
      toast(`Loaded "${state.activePlanTitle}" (${getTierMeta(tier).shortLabel})`);
    });
  });
}

function renderFeedTab() {
  const list = $('feedList');
  const filtered = state.feedFilter === 'ALL'
    ? state.posts
    : state.posts.filter((p) => p.category_tag === state.feedFilter);

  list.innerHTML = filtered
    .map((p) => {
      const meta = getTierMeta(p.category_tag);
      const statsHtml = p.stats
        ? `
          <div class="post-stats-grid">
            <div><strong>${p.stats.distance_km}</strong><span>KM</span></div>
            <div><strong>${p.stats.pace}</strong><span>PACE</span></div>
            <div><strong>${p.stats.time}</strong><span>TIME</span></div>
            <div><strong>+${p.stats.elev_m || 0}m</strong><span>GAIN</span></div>
          </div>`
        : '';
      const mediaImgs = (p.media || [])
        .filter((m) => m.dataUrl || m.videoUrl)
        .map((m) =>
          m.type === 'VIDEO' && m.videoUrl
            ? `<video src="${m.videoUrl}" poster="${m.dataUrl || ''}" controls playsinline></video>`
            : `<img src="${m.dataUrl}" alt="${m.label || 'Capture'}" />`
        )
        .join('');
      const routeBadge = (p.media || []).find((m) => m.type === 'ROUTE_BADGE');
      return `
        <article class="card">
          <div class="post-head">
            <div class="avatar" style="background:${p.author_accent || '#D7FF2F'}">${p.author_initials || 'VR'}</div>
            <div class="post-author">
              <strong>${p.author_name}</strong>
              <span>${p.author_handle}${p.sync_status === 'pending' ? ' · Queued Offline' : ''}</span>
            </div>
            <span class="tier-dot-badge" style="background:${meta.accent}">${meta.shortLabel}</span>
          </div>
          ${p.title ? `<div class="post-title">${p.title}</div>` : ''}
          <p class="post-body">${p.body}</p>
          ${statsHtml}
          ${mediaImgs ? `<div class="post-media-gallery">${mediaImgs}</div>` : ''}
          ${routeBadge ? `<span class="media-route-chip">▲ ${routeBadge.label}</span>` : ''}
          ${p.stats?.avg_hr_bpm ? `<span class="wear-chip-hr">♥ ${p.stats.avg_hr_bpm} bpm · ${p.stats.cadence_spm || '--'} spm</span>` : ''}
          <div class="post-actions">
            <button class="action-link ${p.liked_by_me ? 'liked' : ''}" data-like-id="${p.id}">
              ${p.liked_by_me ? '♥' : '♡'} ${p.likes_count || 0} Vibes
            </button>
            <button class="action-link" data-toggle-reply="${p.id}">
              ◎ ${(p.replies || []).length} Replies
            </button>
          </div>
          <div class="replies-box" id="replies-${p.id}">
            ${(p.replies || [])
              .map((r) => `<div class="reply-item"><strong>${r.author}</strong>${r.body}</div>`)
              .join('')}
            <form class="reply-form" data-reply-form="${p.id}">
              <input type="text" placeholder="Drop a reply..." />
              <button class="btn-mini primary" type="submit">Send</button>
            </form>
          </div>
        </article>`;
    })
    .join('');

  list.querySelectorAll('[data-like-id]').forEach((btn) => {
    btn.addEventListener('click', () => handleLikePost(btn.dataset.likeId));
  });
  list.querySelectorAll('[data-reply-form]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = form.querySelector('input');
      if (input.value.trim()) {
        handleAddReply(form.dataset.replyForm, input.value.trim());
        input.value = '';
      }
    });
  });
}

async function handleLikePost(postId) {
  const post = state.posts.find((p) => p.id === postId);
  if (!post) return;
  post.liked_by_me = !post.liked_by_me;
  post.likes_count = Math.max(0, (post.likes_count || 0) + (post.liked_by_me ? 1 : -1));
  await localDB.put('posts', post);
  await localDB.enqueueOutbox('LIKE', `like-${postId}-${Date.now()}`, { post_id: postId });
  state.outboxCount = (await localDB.getPendingOutbox()).length;
  renderFeedTab();
  updateOnlineUI();
  if (isOnline()) drainOutbox();
}

async function handleAddReply(postId, body) {
  const post = state.posts.find((p) => p.id === postId);
  if (!post) return;
  post.replies = post.replies || [];
  post.replies.push({
    id: `rp-${Date.now()}`,
    author: 'You',
    handle: '@you.vibrun',
    body,
    created_at: new Date().toISOString(),
  });
  await localDB.put('posts', post);
  await localDB.enqueueOutbox('REPLY', `rep-${postId}-${Date.now()}`, { post_id: postId, author: 'You', handle: '@you.vibrun', body });
  state.outboxCount = (await localDB.getPendingOutbox()).length;
  renderFeedTab();
  updateOnlineUI();
  if (isOnline()) drainOutbox();
}

function renderCrewTab() {
  const clubs = state.crewFilter === 'ALL'
    ? state.clubs
    : state.clubs.filter((c) => c.focus_tier === state.crewFilter);
  const runners = state.crewFilter === 'ALL'
    ? state.runners
    : state.runners.filter((r) => r.primary_tier === state.crewFilter);

  $('clubList').innerHTML = clubs
    .map((c) => {
      const meta = getTierMeta(c.focus_tier);
      return `
        <div class="card crew-row">
          <div class="avatar" style="background:${meta.accent}">${meta.shortLabel}</div>
          <div class="crew-info">
            <strong>${c.name}</strong>
            <span>${c.city} · ${c.schedule_label}</span>
            <span>${c.next_run} · ${c.member_count} runners</span>
          </div>
          <button class="btn-mini ${c.is_joined ? 'ghost' : 'primary'}" data-club-id="${c.id}">
            ${c.is_joined ? 'Joined' : 'Join'}
          </button>
        </div>`;
    })
    .join('');

  $('runnerList').innerHTML = runners
    .map((r) => {
      const meta = getTierMeta(r.primary_tier);
      return `
        <div class="card crew-row">
          <div class="avatar" style="background:${r.accent}">${r.initials}</div>
          <div class="crew-info">
            <strong>${r.display_name}</strong>
            <span>${r.city} · ${meta.shortLabel} · ${r.pace_label}</span>
            <span>${r.weekly_km} km/wk · ${r.bio}</span>
          </div>
          <button class="btn-mini ${r.is_following ? 'ghost' : 'primary'}" data-follow-id="${r.id}">
            ${r.is_following ? 'Following' : 'Follow'}
          </button>
        </div>`;
    })
    .join('');

  $('clubList').querySelectorAll('[data-club-id]').forEach((btn) => {
    btn.addEventListener('click', () => handleClubJoin(btn.dataset.clubId));
  });
  $('runnerList').querySelectorAll('[data-follow-id]').forEach((btn) => {
    btn.addEventListener('click', () => handleFollowRunner(btn.dataset.followId));
  });
}

async function handleClubJoin(clubId) {
  const club = state.clubs.find((c) => c.id === clubId);
  if (!club) return;
  club.is_joined = !club.is_joined;
  club.member_count = Math.max(0, club.member_count + (club.is_joined ? 1 : -1));
  await localDB.put('clubs', club);
  await localDB.enqueueOutbox('CLUB_JOIN', `cj-${clubId}-${Date.now()}`, { club_id: clubId });
  state.outboxCount = (await localDB.getPendingOutbox()).length;
  renderCrewTab();
  updateOnlineUI();
  toast(club.is_joined ? `Joined ${club.name}` : `Left ${club.name}`);
  if (isOnline()) drainOutbox();
}

async function handleFollowRunner(runnerId) {
  const r = state.runners.find((x) => x.id === runnerId);
  if (!r) return;
  r.is_following = !r.is_following;
  await localDB.put('runners', r);
  await localDB.enqueueOutbox('FOLLOW', `fl-${runnerId}-${Date.now()}`, { runner_id: runnerId });
  state.outboxCount = (await localDB.getPendingOutbox()).length;
  renderCrewTab();
  updateOnlineUI();
  toast(r.is_following ? `Connected with ${r.display_name}` : `Unfollowed ${r.display_name}`);
  if (isOnline()) drainOutbox();
}

function renderYouTab() {
  const totalKm = state.runs.reduce((sum, r) => sum + (r.distance_meters || 0) / 1000, 0);
  $('statTotalRuns').textContent = String(state.runs.length);
  $('statTotalKm').textContent = totalKm.toFixed(1);
  $('statPbCount').textContent = String(Object.keys(state.pbs).length);
  $('statOutboxCount').textContent = String(state.outboxCount);

  $('pbGrid').innerHTML = PB_TARGETS.map((t) => {
    const rec = state.pbs[t.key];
    return `
      <div class="pb-tile ${rec ? '' : 'empty'}">
        <span>${t.label}</span>
        <strong>${rec ? formatDuration(rec.duration_sec) : '--:--'}</strong>
      </div>`;
  }).join('');

  $('historyList').innerHTML = state.runs.length
    ? state.runs
        .map((r) => {
          const meta = getTierMeta(r.distance_category);
          return `
            <div class="card crew-row">
              <div class="avatar" style="background:${meta.accent}">${meta.shortLabel}</div>
              <div class="crew-info">
                <strong>${r.title}</strong>
                <span>${formatDistanceKm(r.distance_meters)} km · ${formatPace(r.avg_pace_sec_km)}/km · ${formatDuration(r.moving_time_sec)}</span>
                <span>Start: ${r.start_mode} · Stop: ${r.stop_mode}</span>
              </div>
              <button class="btn-mini ghost" data-review-run="${r.id}">Card</button>
            </div>`;
        })
        .join('')
    : '<p class="muted">No saved runs yet. Arm Auto-Start on the Run tab to record your first vibe!</p>';

  $('historyList').querySelectorAll('[data-review-run]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = state.runs.find((x) => x.id === btn.dataset.reviewRun);
      if (r) {
        state.pendingDraft = r;
        generateShareCardPng();
      }
    });
  });

  if (state.trash.length > 0) {
    $('trashHeading').classList.remove('hidden');
    $('trashList').innerHTML = state.trash
      .map(
        (t) => `
        <div class="card crew-row">
          <div class="crew-info">
            <strong>${t.title || 'Discarded Run'}</strong>
            <span>${formatDistanceKm(t.distance_meters)} km · Recoverable 7 days</span>
          </div>
          <button class="btn-mini primary" data-restore-id="${t.id}">Restore</button>
        </div>`
      )
      .join('');
    $('trashList').querySelectorAll('[data-restore-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const item = state.trash.find((x) => x.id === btn.dataset.restoreId);
        if (!item) return;
        await localDB.saveActiveDraft(item);
        await localDB.remove('trash', item.id);
        state.pendingDraft = item;
        await loadLocalState();
        showRecoveryBanner(item);
        renderYouTab();
        toast('Run restored from 7-day trash!');
      });
    });
  } else {
    $('trashHeading').classList.add('hidden');
    $('trashList').innerHTML = '';
  }
}

function renderComposerMedia() {
  const el = $('composerMediaPreview');
  if (state.composerMedia.length === 0) {
    el.classList.add('hidden');
    el.innerHTML = '';
    return;
  }
  el.classList.remove('hidden');
  el.innerHTML = state.composerMedia.map((m) => `<img src="${m.dataUrl}" alt="${m.label}" />`).join('');
}

function selectTier(tierId) {
  state.selectedTier = tierId;
  applyAutoConfigForTier(tierId);
  state.presetRoute = generatePresetRoute(tierId);
  runMap.setRoute(state.presetRoute, buildRunPins());
  document.querySelectorAll('#runTierStrip .tier-pill').forEach((b) => {
    b.classList.toggle('active', b.dataset.tier === tierId);
  });
  $('activeCategoryLabel').textContent = getTierMeta(tierId).label;
}

function switchTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('.tab-view').forEach((s) => s.classList.toggle('active', s.id === `tab-${tab}`));
  document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  if (tab === 'you') renderYouTab();
}

function cameraContextStats() {
  if (state.cameraTarget === 'review' && state.pendingDraft) {
    const d = state.pendingDraft;
    return {
      distLabel: `${formatDistanceKm(d.distance_meters)} KM`,
      paceLabel: `${formatPace(d.avg_pace_sec_km)}/KM`,
      tierLabel: categorizeDistance(d.distance_meters).shortLabel,
      timeLabel: formatDuration(d.moving_time_sec),
      hrLabel: d.avg_hr_bpm ? `♥${d.avg_hr_bpm}` : '',
      distance_m: d.distance_meters,
    };
  }
  const wSnap = wearable.snapshot();
  return {
    distLabel: `${formatDistanceKm(state.cumDistMeters)} KM`,
    paceLabel: `${formatPace(paceCtrl.snapshot().emaPaceSecKm)}/KM`,
    tierLabel: categorizeDistance(state.cumDistMeters).shortLabel,
    timeLabel: formatDuration(paceCtrl.movingTimeSec),
    hrLabel: wSnap.connected && wSnap.hrBpm ? `♥${wSnap.hrBpm}` : '',
    distance_m: state.cumDistMeters,
  };
}

function renderWearableUI() {
  const s = wearable.snapshot();
  const topBtn = $('wearableTopBtn');
  const topLbl = $('wearableTopLabel');
  topBtn.classList.toggle('connected', s.connected);
  topLbl.textContent = s.connected ? `♥ ${s.hrBpm || '--'}` : 'Band';

  // Run tab strip
  $('wearUnpairedRow').classList.toggle('hidden', s.connected);
  $('wearPairedRow').classList.toggle('hidden', !s.connected);
  if (s.connected) {
    $('metricHr').textContent = String(s.hrBpm || '--');
    const zp = $('metricHrZone');
    zp.textContent = `${s.hrZone.id}`;
    zp.style.background = s.hrZone.color;
    $('metricCadence').innerHTML = `${s.cadenceSpm || '--'} <small>spm</small>`;
    $('wearStripName').textContent = (s.device?.shortName || 'BAND 9 ACT').toUpperCase();
    $('metricWearBat').textContent = `${s.batteryPct}%`;
  }

  // You tab card
  if (s.connected) {
    $('youWearableTitle').textContent = s.device?.name || 'Xiaomi Smart Band 9 Active';
    $('youWearableSub').textContent = `${s.mode === 'web_ble' ? 'Live Web BLE' : 'BLE Sim'} · ${s.batteryPct}% battery · ♥ ${s.hrBpm} bpm`;
    $('youWearableBtn').textContent = 'Manage';
  } else {
    $('youWearableTitle').textContent = 'No Wearable Paired';
    $('youWearableSub').textContent = 'Pair Xiaomi Smart Band 9 Active for live HR & cadence';
    $('youWearableBtn').textContent = 'Pair';
  }

  // Wearable Hub Modal live Band 9 Active capsule preview
  const now = new Date();
  $('bandFaceTime').textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  $('bandFaceBat').textContent = `${s.batteryPct}%`;
  $('bandFaceHr').textContent = s.connected ? String(s.hrBpm || '--') : '--';
  $('bandFaceCad').textContent = s.connected ? `${s.cadenceSpm || 0} spm` : '-- spm';
  $('bandFaceSpo2').textContent = `SpO₂ ${s.spo2Pct}%`;
  const zTag = $('bandFaceZone');
  zTag.textContent = s.connected ? `${s.hrZone.id} · ${s.hrZone.label.toUpperCase()}` : 'READY';
  zTag.style.color = s.connected ? s.hrZone.color : '#D7FF2F';
  const capsule = $('bandCapsule');
  capsule.classList.toggle('connected', s.connected);
  capsule.classList.toggle('buzzing', s.isBuzzing);
  $('bandBuzzLabel').classList.toggle('hidden', !s.isBuzzing);
  if (s.isBuzzing) $('bandBuzzLabel').textContent = s.lastBuzzLabel || 'BUZZ';

  $('wearModalBadge').textContent = s.connected
    ? `CONNECTED · ${s.mode === 'native_ble' ? 'ANDROID BLE' : s.mode === 'web_ble' ? 'WEB BLE' : 'SIM BLE'}`
    : 'BLE 5.3 · V1 LAUNCH';
  $('wearModalTitle').textContent = s.connected ? (s.device?.name || 'Xiaomi Smart Band 9 Active') : 'Xiaomi Smart Band 9 Active';
  $('wearModalStatus').textContent = s.connected
    ? `Model ${s.device?.model || 'M2435B1'} · fw ${s.fwVersion} · ${s.batteryPct}% battery`
    : 'Model M2435B1 · Connected Phone GPS + Live HR/Cadence';

  const chkConn = $('chkWearConn');
  if (chkConn) {
    chkConn.textContent = s.connected ? '✓ Connected: true' : '· Connected: false';
    chkConn.className = `check-pill ${s.connected ? 'ok' : 'warn'}`;
  }
  const chkSync = $('chkWearSync');
  if (chkSync) {
    const syncLbl = s.syncStatus === 'syncing' ? 'Syncing...' : s.syncStatus === 'synced' ? 'Synced' : 'Idle';
    chkSync.textContent = `${s.syncStatus === 'synced' ? '✓' : '·'} Sync: ${syncLbl}`;
    chkSync.className = `check-pill ${s.syncStatus === 'synced' ? 'ok' : ''}`;
  }
  const lastSyncEl = $('wearLastSyncText');
  if (lastSyncEl) {
    lastSyncEl.textContent = s.lastSyncedAt
      ? `Synced ${new Date(s.lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
      : 'Not synced yet';
  }
  if ($('syncStepsVal')) $('syncStepsVal').textContent = String(s.stepsToday || 0);
  if ($('syncHrVal')) $('syncHrVal').textContent = s.hrBpm ? `${s.hrBpm}${s.hrSource === 'est' ? '*' : ''}` : '--';
  if ($('syncSpo2Val')) $('syncSpo2Val').textContent = `${s.spo2Pct || 98}%`;
  if ($('syncKcalVal')) $('syncKcalVal').textContent = String(s.caloriesKcal || 0);

  $('wearConnectActions').classList.toggle('hidden', s.connected);
  $('wearConnectedPanel').classList.toggle('hidden', !s.connected);
  if (s.connected) $('bleDeviceList')?.classList.add('hidden');
  $('toggleWearHaptics').checked = s.hapticsEnabled;
  $('toggleTunnelGuard').checked = s.tunnelGuardEnabled;

  // 5-Zone HR Distribution Chart
  const totalSec = Math.max(1, Object.values(s.zoneSeconds).reduce((a, b) => a + b, 0));
  $('hrZoneChart').innerHTML = HR_ZONES.map((z) => {
    const sec = s.zoneSeconds[z.id] || 0;
    const pct = Math.round((sec / totalSec) * 100);
    return `
      <div class="zone-row">
        <span style="color:${z.color};font-weight:800">${z.id}</span>
        <div class="zone-bar-bg"><div class="zone-bar-fill" style="width:${Math.max(sec > 0 ? 6 : 0, pct)}%;background:${z.color}"></div></div>
        <span style="text-align:right">${pct}%</span>
      </div>`;
  }).join('');

  // Supported catalog list
  $('wearableCatalogList').innerHTML = SUPPORTED_WEARABLES.map((dev) => {
    const isActive = s.connected && s.device?.id === dev.id;
    return `
      <div class="card crew-row">
        <div class="avatar" style="background:${dev.accent};font-size:10px">${dev.type === 'SMART_BAND' ? 'BAND' : 'WTCH'}</div>
        <div class="crew-info">
          <strong>${dev.name}</strong>
          <span>${dev.protocol}</span>
          <span>${dev.badge} · ${dev.batteryDays}d bat · ${dev.gpsMode}</span>
        </div>
        <button class="btn-mini ${isActive ? 'ghost' : 'primary'}" data-pair-device="${dev.id}">
          ${isActive ? 'Active' : dev.status === 'PLANNED' ? 'Preview' : 'Pair'}
        </button>
      </div>`;
  }).join('');

  $('wearableCatalogList').querySelectorAll('[data-pair-device]').forEach((btn) => {
    btn.addEventListener('click', () => connectWearableSim(btn.dataset.pairDevice));
  });
}

async function connectWearableSim(deviceId = 'xiaomi-band-9-active') {
  const rec = wearable.connectSimulated(deviceId);
  await localDB.savePairedWearable(rec);
  await localDB.enqueueOutbox('WEARABLE', `wear-${rec.id}-${Date.now()}`, rec);
  state.outboxCount = (await localDB.getPendingOutbox()).length;
  renderWearableUI();
  updateOnlineUI();
  wearable.triggerWristHaptic('start', 'Paired!');
  toast(`${rec.name} paired (offline-ready)`);
  if (isOnline()) drainOutbox();
}

function bindEvents() {
  // Navigation
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Theme toggle
  $('themeToggleBtn').addEventListener('click', () => {
    const root = document.documentElement;
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    runMap._renderMesh();
  });

  // Simulated Offline / Online toggle
  $('offlineToggleBtn').addEventListener('click', async () => {
    state.simulatedOffline = !state.simulatedOffline;
    updateOnlineUI();
    if (!state.simulatedOffline) {
      toast('Back online — draining sync outbox...');
      await drainOutbox();
    } else {
      toast('Offline mode ON — runs, 3D mesh, PBs & camera stay active!');
    }
  });

  // Quick camera from topbar
  $('quickCamBtn').addEventListener('click', () => {
    state.cameraTarget = state.activeTab === 'vibes' ? 'composer' : 'run';
    camera.open(cameraContextStats(), 'PHOTO');
  });

  // Wearable Hub modal openers & actions
  const openWearableModal = () => {
    renderWearableUI();
    $('wearableModal').classList.add('open');
  };
  $('wearableTopBtn').addEventListener('click', openWearableModal);
  $('wearableRunStrip').addEventListener('click', openWearableModal);
  $('youWearableBtn').addEventListener('click', openWearableModal);
  $('closeWearableBtn').addEventListener('click', () => $('wearableModal').classList.remove('open'));
  $('btnPairBandSim').addEventListener('click', () => connectWearableSim('xiaomi-band-9-active'));
  const renderDiscoveredBle = (devices) => {
    const el = $('bleDeviceList');
    if (!el) return;
    if (!devices || devices.length === 0) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    el.classList.remove('hidden');
    el.innerHTML = devices
      .map(
        (d) => `
        <div class="card crew-row">
          <div class="crew-info">
            <strong>${d.name}</strong>
            <span>${d.source === 'connected' ? 'Already connected to phone' : d.source === 'bonded' ? 'Paired in Android Bluetooth' : 'Nearby BLE signal'}</span>
          </div>
          <button class="btn-mini primary" data-ble-id="${d.deviceId}" data-ble-name="${d.name}">Connect</button>
        </div>`
      )
      .join('');
    el.querySelectorAll('[data-ble-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        toast(`Connecting ${btn.dataset.bleName}...`);
        const res = await wearable.connectNativeBleDevice(btn.dataset.bleId, btn.dataset.bleName, 'xiaomi-band-9-active');
        if (res.ok) {
          await localDB.savePairedWearable(res.device);
          await localDB.enqueueOutbox('WEARABLE', `wear-${res.device.id}-${Date.now()}`, res.device);
          state.outboxCount = (await localDB.getPendingOutbox()).length;
          renderWearableUI();
          updateOnlineUI();
          toast(`Connected & synced ${res.device.name}!`);
          if (isOnline()) drainOutbox();
        } else {
          toast(res.reason || 'Failed to connect device');
        }
      });
    });
  };
  const runBlePairFlow = async (acceptAll = false) => {
    if (wearable.snapshot().isNativeBle) {
      toast('Scanning phone Bluetooth for bands & watches...');
      const scan = await wearable.scanNativeBle(renderDiscoveredBle, acceptAll);
      renderDiscoveredBle(scan.devices);
      if (scan.devices.length === 0) toast(scan.reason);
      else toast(`Found ${scan.devices.length} device(s) — tap Connect!`);
      return;
    }
    toast(acceptAll ? 'Opening unfiltered Bluetooth picker...' : 'Scanning BLE for Xiaomi Smart Band 9 Active...');
    const res = await wearable.connectRealBle('xiaomi-band-9-active', acceptAll);
    if (res.ok) {
      await localDB.savePairedWearable(res.device);
      await localDB.enqueueOutbox('WEARABLE', `wear-${res.device.id}-${Date.now()}`, res.device);
      state.outboxCount = (await localDB.getPendingOutbox()).length;
      renderWearableUI();
      updateOnlineUI();
      toast(`Connected to ${res.device.name}!`);
      if (isOnline()) drainOutbox();
    } else {
      toast(res.reason);
    }
  };
  $('btnPairBandBle').addEventListener('click', () => runBlePairFlow(false));
  $('btnScanAllBle').addEventListener('click', () => runBlePairFlow(true));
  $('btnSyncWearableNow').addEventListener('click', async () => {
    toast('Syncing data from wearable...');
    const res = await wearable.syncWearableData();
    if (res.ok) {
      await localDB.savePairedWearable(wearable.getPairedRecord());
      await localDB.enqueueOutbox('WEARABLE_SYNC', `wsync-${Date.now()}`, res.payload);
      state.outboxCount = (await localDB.getPendingOutbox()).length;
      renderWearableUI();
      updateOnlineUI();
      wearable.triggerWristHaptic('split', 'Synced!');
      toast(`Synced: ${res.payload.steps_today} steps · ♥ ${res.payload.hr_bpm} bpm · ${res.payload.battery_pct}% bat`);
      if (isOnline()) drainOutbox();
    } else {
      toast(res.reason || 'Wearable sync failed');
    }
  });
  $('btnImportBandRun').addEventListener('click', async () => {
    const imported = wearable.generateBandWorkoutImport(state.selectedTier);
    state.pendingDraft = imported;
    await localDB.saveActiveDraft(imported);
    $('wearableModal').classList.remove('open');
    showRecoveryBanner(imported);
    renderReviewModal();
    $('reviewModal').classList.add('open');
    toast(`Imported ${imported.title} from wearable!`);
  });
  $('toggleWearHaptics').addEventListener('change', (e) => {
    wearable.hapticsEnabled = e.target.checked;
    const rec = wearable.getPairedRecord();
    if (rec) localDB.savePairedWearable(rec);
  });
  $('toggleTunnelGuard').addEventListener('change', (e) => {
    wearable.tunnelGuardEnabled = e.target.checked;
    const rec = wearable.getPairedRecord();
    if (rec) localDB.savePairedWearable(rec);
  });
  $('btnTestBuzz').addEventListener('click', () => wearable.triggerWristHaptic('split', 'Vibrun Ready!'));
  $('btnDisconnectWearable').addEventListener('click', async () => {
    wearable.disconnect();
    await localDB.clearPairedWearable();
    renderWearableUI();
    toast('Wearable disconnected');
  });

  // Mobile Install Banner & Modal actions
  const openInstallModal = async () => {
    renderInstallUI();
    $('installModal').classList.add('open');
    currentInstallUrl = await installer.resolveInstallUrl();
    $('installUrlText').textContent = currentInstallUrl;
    renderQrToCanvas($('installQrCanvas'), currentInstallUrl, { size: 204 });
    const isLocalHttps = currentInstallUrl.startsWith('https://') && /192\.168|10\.|172\./.test(currentInstallUrl);
    $('installQrHint').textContent = isLocalHttps
      ? 'Local Wi-Fi HTTPS ready — scan with phone camera & proceed once to install!'
      : 'Scan with your phone camera or copy the link to install offline.';
  };
  $('installBannerBtn').addEventListener('click', async () => {
    if (installer.canPromptNative()) {
      const res = await installer.triggerNativeInstall();
      if (res.outcome === 'accepted') {
        toast('Vibrun installed on your device!');
        return;
      }
    }
    await openInstallModal();
  });
  $('installBannerDismissBtn').addEventListener('click', () => {
    installBannerDismissed = true;
    $('installBanner').classList.add('hidden');
  });
  $('youInstallBtn').addEventListener('click', openInstallModal);
  $('closeInstallBtn').addEventListener('click', () => $('installModal').classList.remove('open'));
  $('btnNativeInstallNow').addEventListener('click', async () => {
    const res = await installer.triggerNativeInstall();
    if (res.outcome === 'accepted') {
      $('installModal').classList.remove('open');
      toast('Vibrun installed!');
    }
  });
  $('btnCopyInstallUrl').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(currentInstallUrl || window.location.href);
      toast('Install URL copied!');
    } catch (_err) {
      toast('Select and copy the URL shown above');
    }
  });

  // Recovery Banner
  $('recoveryReviewBtn').addEventListener('click', () => {
    if (state.pendingDraft) {
      renderReviewModal();
      $('reviewModal').classList.add('open');
    }
  });
  $('recoveryDismissBtn').addEventListener('click', () => hideRecoveryBanner());

  // Map controls
  $('btnMap3D').addEventListener('click', () => {
    const is3d = runMap.toggle3D();
    $('btnMap3D').textContent = is3d ? '3D' : '2D';
    $('btnMap3D').classList.toggle('active', is3d);
  });
  $('btnMapMode').addEventListener('click', () => {
    runMap.switchMode(runMap.mode === 'osm' ? 'mesh' : 'osm');
  });
  $('btnMapFly').addEventListener('click', () => {
    const flying = runMap.toggleFly();
    $('btnMapFly').classList.toggle('active', flying);
    $('btnMapFly').textContent = flying ? 'Stop' : 'Fly';
  });
  $('btnMapReset').addEventListener('click', () => {
    runMap.recenter();
    $('btnMapFly').classList.remove('active');
    $('btnMapFly').textContent = 'Fly';
  });

  // Tier selection on Run tab
  document.querySelectorAll('#runTierStrip .tier-pill').forEach((btn) => {
    btn.addEventListener('click', () => selectTier(btn.dataset.tier));
  });

  // Primary Run button
  $('btnPrimaryRun').addEventListener('click', () => {
    const st = paceCtrl.state;
    if (st === 'IDLE') {
      paceCtrl.arm();
      toast('Auto-Start armed! Start moving (or slide pace) to begin.');
    } else if (st === 'ARMED') {
      paceCtrl.manualStart();
    } else if (st === 'RECORDING') {
      finalizeRunAsDraft('manual');
    } else {
      paceCtrl.resume();
    }
    renderTelemetryUI();
  });

  $('btnManualStart').addEventListener('click', () => {
    paceCtrl.manualStart();
    if (state.simSpeedMps < 1) {
      state.simSpeedMps = 3.2;
      $('paceSlider').value = '3.2';
    }
    renderTelemetryUI();
  });

  $('btnPauseResume').addEventListener('click', () => {
    if (paceCtrl.state === 'RECORDING') paceCtrl.manualPause();
    else paceCtrl.resume();
    renderTelemetryUI();
  });

  $('btnFinishRun').addEventListener('click', () => finalizeRunAsDraft('manual'));

  $('btnRealGpsToggle').addEventListener('click', () => {
    state.realGpsEnabled = !state.realGpsEnabled;
    $('btnRealGpsToggle').textContent = state.realGpsEnabled ? 'GPS: Live' : 'GPS: Sim';
    if (state.realGpsEnabled && navigator.geolocation) {
      state.gpsWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          const { latitude, longitude, altitude, speed } = pos.coords;
          const prev = state.trackPoints[state.trackPoints.length - 1];
          const delta = prev ? haversineMeters(prev.lat, prev.lng, latitude, longitude) : 0;
          const spd = Number.isFinite(speed) && speed >= 0 ? speed : 0;
          state.lastRealGpsSpeedMps = spd;
          state.lastRealGpsAtMs = Date.now();
          const snap = paceCtrl.snapshot();
          if (snap.state === 'RECORDING' && delta > 1) {
            state.cumDistMeters += delta;
            state.trackPoints.push({
              seq: state.trackPoints.length,
              lat: latitude,
              lng: longitude,
              alt_m: Math.round(altitude || 20),
              cum_dist_m: Math.round(state.cumDistMeters),
              moving_sec: Math.round(snap.movingTimeSec),
              pace_sec_km: Math.round(speedMpsToPace(spd) || 300),
              speed_mps: Number(spd.toFixed(2)),
            });
            runMap.setRoute(state.trackPoints, buildRunPins());
          }
          renderTelemetryUI(snap);
        },
        () => toast('GPS permission denied — switching back to Simulator'),
        { enableHighAccuracy: true, maximumAge: 1000 }
      );
      toast('Live device GPS enabled');
    } else if (state.gpsWatchId !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(state.gpsWatchId);
      state.gpsWatchId = null;
    }
  });

  // Mid-run Camera buttons
  $('btnMidCamPhoto').addEventListener('click', () => {
    state.cameraTarget = 'run';
    camera.open(cameraContextStats(), 'PHOTO');
  });
  $('btnMidCamVideo').addEventListener('click', () => {
    state.cameraTarget = 'run';
    camera.open(cameraContextStats(), 'VIDEO');
  });

  // Pace Simulator controls
  $('paceSlider').addEventListener('input', (e) => {
    state.simSpeedMps = parseFloat(e.target.value);
    renderTelemetryUI();
  });
  document.querySelectorAll('.sim-presets [data-speed]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.simSpeedMps = parseFloat(btn.dataset.speed);
      $('paceSlider').value = String(state.simSpeedMps);
      renderTelemetryUI();
    });
  });

  $('btnSimPlusKm').addEventListener('click', () => {
    if (paceCtrl.state === 'IDLE' || paceCtrl.state === 'ARMED') {
      paceCtrl.manualStart();
    }
    const pace = state.simSpeedMps >= 1.5 ? speedMpsToPace(state.simSpeedMps) : 275;
    for (let i = 0; i < 10; i++) {
      paceCtrl.movingTimeSec += pace / 10;
      paceCtrl.elapsedTimeSec += pace / 10;
      appendSimulatedStep(100, 1000 / pace, paceCtrl.movingTimeSec);
    }
    persistActiveSessionCheckpoint();
    renderTelemetryUI();
    toast(`+1.00 KM split (${formatPace(pace)}/km)`);
  });

  $('btnSimHit5K').addEventListener('click', () => {
    selectTier('5K');
    paceCtrl.reset();
    paceCtrl.manualStart();
    paceCtrl.startMode = 'auto_pace';
    state.trackPoints = [];
    state.cumDistMeters = 0;
    state.elevGainM = 0;
    const pts = generatePresetRoute('5K');
    // Make it beat the seeded 23:55 (1435s) 5K PB (~22:10!)
    state.trackPoints = pts.map((p, i) => ({
      ...p,
      moving_sec: Math.round((i / (pts.length - 1)) * 1330),
      pace_sec_km: Math.round(262 + 12 * Math.sin(i * 0.3)),
    }));
    state.cumDistMeters = state.trackPoints[state.trackPoints.length - 1].cum_dist_m;
    state.elevGainM = 46;
    paceCtrl.movingTimeSec = 1330;
    paceCtrl.elapsedTimeSec = 1345;
    runMap.setRoute(state.trackPoints, buildRunPins());
    finalizeRunAsDraft('auto_pace_countdown');
  });

  $('btnFastDemoMode').addEventListener('click', () => {
    state.fastDemoMode = !state.fastDemoMode;
    applyAutoConfigForTier(state.selectedTier);
    $('btnFastDemoMode').textContent = state.fastDemoMode ? 'Fast Auto-Stop: ON' : 'Fast Auto-Stop: OFF';
    toast(state.fastDemoMode ? 'Demo timings: 2s start · 3s pause · 5s+8s stop' : 'Production timings: 3s start · 4s pause · 180s+15s stop');
  });

  // Auto-Stop Modal buttons
  $('autoStopCancelBtn').addEventListener('click', () => {
    paceCtrl.resume();
    state.simSpeedMps = 3.1;
    $('paceSlider').value = '3.1';
    $('autoStopModal').classList.remove('open');
    toast('Kept running — auto-stop canceled!');
  });
  $('autoStopFinishNowBtn').addEventListener('click', () => {
    $('autoStopModal').classList.remove('open');
    finalizeRunAsDraft('auto_pace_countdown');
  });

  // Review Modal buttons
  $('closeReviewBtn').addEventListener('click', () => {
    $('reviewModal').classList.remove('open');
    toast('Draft safely stored locally — reopen anytime!');
  });
  $('reviewCamPhotoBtn').addEventListener('click', () => {
    state.cameraTarget = 'review';
    camera.open(cameraContextStats(), 'PHOTO');
  });
  $('reviewCamVideoBtn').addEventListener('click', () => {
    state.cameraTarget = 'review';
    camera.open(cameraContextStats(), 'VIDEO');
  });
  $('reviewExportCardBtn').addEventListener('click', () => generateShareCardPng());
  $('reviewDiscardBtn').addEventListener('click', () => discardDraftToTrash());
  $('reviewSaveShareBtn').addEventListener('click', () => saveAndShareDraft());

  // Share Card Modal
  $('closeShareCardBtn').addEventListener('click', () => $('shareCardModal').classList.remove('open'));

  // Filters
  document.querySelectorAll('#trainTierFilter .filter-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.trainFilter = btn.dataset.tier;
      document.querySelectorAll('#trainTierFilter .filter-chip').forEach((b) => b.classList.toggle('active', b === btn));
      renderTrainTab();
    });
  });
  document.querySelectorAll('#feedFilterTabs .filter-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.feedFilter = btn.dataset.filter;
      document.querySelectorAll('#feedFilterTabs .filter-chip').forEach((b) => b.classList.toggle('active', b === btn));
      renderFeedTab();
    });
  });
  document.querySelectorAll('#crewTierFilter .filter-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.crewFilter = btn.dataset.tier;
      document.querySelectorAll('#crewTierFilter .filter-chip').forEach((b) => b.classList.toggle('active', b === btn));
      renderCrewTab();
    });
  });

  // Social Composer
  $('openComposerBtn').addEventListener('click', () => $('composerModal').classList.add('open'));
  $('closeComposerBtn').addEventListener('click', () => $('composerModal').classList.remove('open'));
  document.querySelectorAll('#composerTierRow .filter-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.composerTier = btn.dataset.tier;
      document.querySelectorAll('#composerTierRow .filter-chip').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });
  $('composerCamPhotoBtn').addEventListener('click', () => {
    state.cameraTarget = 'composer';
    camera.open(null, 'PHOTO');
  });
  $('composerCamVideoBtn').addEventListener('click', () => {
    state.cameraTarget = 'composer';
    camera.open(null, 'VIDEO');
  });
  $('composerSubmitBtn').addEventListener('click', async () => {
    const body = $('composerBody').value.trim();
    if (!body && state.composerMedia.length === 0) {
      toast('Write a thought or capture a photo/video first');
      return;
    }
    const post = {
      id: `post-${Date.now()}`,
      client_post_id: `cp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      author_name: 'You',
      author_handle: '@you.vibrun',
      author_initials: 'VR',
      author_accent: '#D7FF2F',
      post_type: state.composerMedia.length ? 'PHOTO_VIDEO' : 'TEXT_THREAD',
      category_tag: state.composerTier,
      title: null,
      body: body || 'Fresh vibe straight from the route.',
      stats: null,
      media: state.composerMedia.map((m) => ({ type: m.type, label: m.label, dataUrl: m.dataUrl, videoUrl: m.videoUrl, has_overlay: m.has_overlay })),
      likes_count: 0,
      liked_by_me: false,
      replies: [],
      visibility: 'public',
      sync_status: 'pending',
      created_at: new Date().toISOString(),
    };
    await localDB.put('posts', post);
    await localDB.enqueueOutbox('POST', post.client_post_id, post);
    $('composerBody').value = '';
    state.composerMedia = [];
    renderComposerMedia();
    $('composerModal').classList.remove('open');
    await loadLocalState();
    renderFeedTab();
    updateOnlineUI();
    if (isOnline()) drainOutbox();
    else toast('Post saved offline — will sync automatically');
  });

  // Camera modal controls
  $('camCloseBtn').addEventListener('click', () => camera.close());
  $('camFlipBtn').addEventListener('click', () => camera.flipCamera());
  $('camOverlayBtn').addEventListener('click', () => {
    const on = camera.toggleOverlay();
    $('camOverlayBtn').textContent = on ? 'Stats ON' : 'Stats OFF';
    $('camOverlayBtn').classList.toggle('active', on);
  });
  document.querySelectorAll('.cam-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.cam-mode-btn').forEach((b) => b.classList.toggle('active', b === btn));
      camera.setMode(btn.dataset.mode);
    });
  });
  $('camShutterBtn').addEventListener('click', () => camera.triggerShutter());

  // Browser connectivity events
  window.addEventListener('online', () => {
    updateOnlineUI();
    drainOutbox();
  });
  window.addEventListener('offline', () => updateOnlineUI());
}

function renderInstallUI() {
  const s = installer.snapshot();
  const banner = $('installBanner');
  if (banner) {
    banner.classList.toggle('hidden', s.isInstalled || installBannerDismissed);
    $('installBannerBtn').textContent = s.canPromptNative ? 'Install Now' : 'Install';
    $('installBannerSub').textContent = s.canPromptNative
      ? '1-tap native app install ready!'
      : 'Offline-ready on iPhone & Android';
  }
  const btnNative = $('btnNativeInstallNow');
  if (btnNative) btnNative.classList.toggle('hidden', !s.canPromptNative || s.isInstalled);

  const setCheck = (id, ok, label) => {
    const el = $(id);
    if (!el) return;
    el.textContent = `${ok ? '✓' : '·'} ${label}`;
    el.className = `check-pill ${ok ? 'ok' : 'warn'}`;
  };
  setCheck('chkHttps', s.isSecure, s.isSecure ? 'HTTPS Secure' : 'Needs HTTPS');
  setCheck('chkSw', s.hasServiceWorker, 'Offline SW');
  setCheck('chkStandalone', s.isInstalled, s.isInstalled ? 'Installed' : 'Ready');

  const youTitle = $('youInstallTitle');
  const youSub = $('youInstallSub');
  const youBtn = $('youInstallBtn');
  if (youTitle && youSub && youBtn) {
    if (s.isInstalled) {
      youTitle.textContent = 'Vibrun Installed';
      youSub.textContent = 'Running standalone offline · tap to share QR';
      youBtn.textContent = 'Share';
    } else {
      youTitle.textContent = 'Install on Mobile Device';
      youSub.textContent = s.canPromptNative
        ? '1-tap install ready for this device'
        : 'Scan QR for phone HTTPS, Home Screen, or Android APK';
      youBtn.textContent = 'Install';
    }
  }
}

init();
