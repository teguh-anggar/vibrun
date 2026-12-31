/**
 * Vibrun Wearable Hub (Pure Isomorphic Helpers + Web Bluetooth GATT / Sim Manager)
 * Flagship v1 launch device: Xiaomi Smart Band 9 Active (Model M2435B1)
 * Extensible to standard Bluetooth SIG smart bands & smart watches (0x180D / 0x1814 / 0x180F / 0x1802).
 */

export const SUPPORTED_WEARABLES = [
  {
    id: 'xiaomi-band-9-active',
    name: 'Xiaomi Smart Band 9 Active',
    shortName: 'Band 9 Active',
    brand: 'Xiaomi',
    model: 'M2435B1',
    type: 'SMART_BAND',
    status: 'READY',
    badge: 'v1 Launch',
    protocol: 'BLE 5.3 · GATT 0x180D / 0xFE95',
    gpsMode: 'Connected Phone GPS',
    batteryDays: 18,
    accent: '#D7FF2F',
    features: ['Live HR (Z1–Z5)', 'Wrist Cadence', 'SpO2', 'Haptic Alerts'],
  },
  {
    id: 'xiaomi-band-9-pro',
    name: 'Xiaomi Smart Band 9 / 9 Pro',
    shortName: 'Band 9 Pro',
    brand: 'Xiaomi',
    model: 'M2401B1',
    type: 'SMART_BAND',
    status: 'COMPATIBLE',
    badge: 'BLE Ready',
    protocol: 'BLE 5.3 · GATT HR Broadcast',
    gpsMode: 'Connected / Standalone GNSS',
    batteryDays: 21,
    accent: '#2CE5C2',
    features: ['Live HR', 'Cadence', 'Wrist Alerts'],
  },
  {
    id: 'xiaomi-watch-s4',
    name: 'Xiaomi Watch S3 / S4',
    shortName: 'Watch S4',
    brand: 'Xiaomi',
    model: 'M2424W1',
    type: 'SMART_WATCH',
    status: 'COMPATIBLE',
    badge: 'Phase 2',
    protocol: 'BLE GATT HR + Dual-Band GNSS',
    gpsMode: 'Dual-Band GPS + Phone Sync',
    batteryDays: 15,
    accent: '#38BDF8',
    features: ['Live HR', 'Dual-Band GPS', 'Barometer'],
  },
  {
    id: 'garmin-forerunner',
    name: 'Garmin Forerunner / HRM',
    shortName: 'Garmin',
    brand: 'Garmin',
    model: 'BLE-0x180D',
    type: 'SMART_WATCH',
    status: 'COMPATIBLE',
    badge: 'Standard BLE',
    protocol: 'BLE HR Broadcast 0x180D',
    gpsMode: 'Phone or Watch GNSS',
    batteryDays: 14,
    accent: '#FF9F1C',
    features: ['Live HR Broadcast', 'RR Intervals'],
  },
  {
    id: 'coros-pace',
    name: 'Coros Pace / HR Monitor',
    shortName: 'Coros',
    brand: 'Coros',
    model: 'BLE-0x180D',
    type: 'SMART_WATCH',
    status: 'COMPATIBLE',
    badge: 'Standard BLE',
    protocol: 'BLE HR Broadcast 0x180D',
    gpsMode: 'Phone or Watch GNSS',
    batteryDays: 17,
    accent: '#FF5722',
    features: ['Live HR Broadcast', 'Ultra Ready'],
  },
  {
    id: 'apple-wearos',
    name: 'Apple Watch / Wear OS',
    shortName: 'Watch Bridge',
    brand: 'Multi-Brand',
    model: 'OS-BRIDGE',
    type: 'SMART_WATCH',
    status: 'PLANNED',
    badge: 'Health Bridge',
    protocol: 'HealthKit / Health Connect',
    gpsMode: 'Native Watch + Cloud Sync',
    batteryDays: 2,
    accent: '#A78BFA',
    features: ['Workout Sync', 'HR Zones', 'Background Sync'],
  },
];

export const HR_ZONES = [
  { id: 'Z1', label: 'Warmup', minPct: 0, maxPct: 0.6, color: '#8A8F99' },
  { id: 'Z2', label: 'Easy Aerobic', minPct: 0.6, maxPct: 0.7, color: '#2CE5C2' },
  { id: 'Z3', label: 'Tempo', minPct: 0.7, maxPct: 0.8, color: '#D7FF2F' },
  { id: 'Z4', label: 'Threshold', minPct: 0.8, maxPct: 0.9, color: '#FF9F1C' },
  { id: 'Z5', label: 'VO2 Max', minPct: 0.9, maxPct: 2.0, color: '#FF5722' },
];

/**
 * Parse Bluetooth SIG Heart Rate Measurement characteristic (0x2A37).
 * Handles both 8-bit and 16-bit BPM, sensor contact status, and optional RR-intervals (1/1024s).
 */
export function parseHeartRateMeasurement(dataView) {
  if (!dataView || dataView.byteLength < 2) return null;
  const flags = dataView.getUint8(0);
  const is16Bit = (flags & 0x01) !== 0;
  const contactSupported = (flags & 0x04) !== 0;
  const contactDetected = contactSupported ? (flags & 0x02) !== 0 : true;
  const energyPresent = (flags & 0x08) !== 0;
  const rrPresent = (flags & 0x10) !== 0;

  let offset = 1;
  let bpm = 0;
  if (is16Bit) {
    if (dataView.byteLength < offset + 2) return null;
    bpm = dataView.getUint16(offset, true);
    offset += 2;
  } else {
    bpm = dataView.getUint8(offset);
    offset += 1;
  }

  if (energyPresent && dataView.byteLength >= offset + 2) {
    offset += 2;
  }

  const rrMs = [];
  if (rrPresent) {
    while (dataView.byteLength >= offset + 2) {
      const rawRr = dataView.getUint16(offset, true);
      rrMs.push(Math.round((rawRr / 1024) * 1000));
      offset += 2;
    }
  }

  return { bpm, contactDetected, rrMs };
}

/**
 * Parse Bluetooth SIG Running Speed & Cadence Measurement characteristic (0x2A53).
 */
export function parseRscMeasurement(dataView) {
  if (!dataView || dataView.byteLength < 4) return null;
  const flags = dataView.getUint8(0);
  const speedMps = dataView.getUint16(1, true) / 256;
  const cadenceSpm = dataView.getUint8(3);
  const isRunning = (flags & 0x04) !== 0;
  return {
    speedMps: Number(speedMps.toFixed(2)),
    cadenceSpm,
    isRunning,
  };
}

/**
 * Classify BPM into one of 5 athletic HR Zones based on user max HR.
 */
export function classifyHrZone(bpm, maxHr = 190) {
  const b = Math.max(0, Number(bpm) || 0);
  const m = Math.max(120, Number(maxHr) || 190);
  const pct = b / m;
  for (let i = HR_ZONES.length - 1; i >= 0; i--) {
    if (pct >= HR_ZONES[i].minPct) {
      return { ...HR_ZONES[i], pct: Math.round(pct * 100) };
    }
  }
  return { ...HR_ZONES[0], pct: Math.round(pct * 100) };
}

export function getWearableCatalogItem(id = 'xiaomi-band-9-active') {
  return SUPPORTED_WEARABLES.find((d) => d.id === id) || SUPPORTED_WEARABLES[0];
}

export class WearableManager {
  constructor(options = {}) {
    this.maxHr = options.maxHr || 190;
    this.onUpdate = options.onUpdate || (() => {});
    this.onHaptic = options.onHaptic || (() => {});

    this.connected = false;
    this.mode = 'none'; // 'none' | 'sim_ble' | 'web_ble'
    this.device = null;
    this.bleDevice = null;
    this.alertChar = null;

    // Settings
    this.hapticsEnabled = true;
    this.tunnelGuardEnabled = true;

    // Live telemetry
    this.hrBpm = 0;
    this.spo2Pct = 98;
    this.cadenceSpm = 0;
    this.batteryPct = 92;
    this.fwVersion = 'v1.2.48';
    this.hrZone = classifyHrZone(0, this.maxHr);
    this.lastBuzzLabel = '';
    this.lastBuzzAt = 0;

    // Real BLE flags (if real band only provides HR 0x180D, we keep HR real and synthesize cadence if absent)
    this.hasRealCadence = false;

    this.resetRunStats();
  }

  resetRunStats() {
    this.hrSamples = [];
    this.cadenceSamples = [];
    this.maxHrSeen = 0;
    this.zoneSeconds = { Z1: 0, Z2: 0, Z3: 0, Z4: 0, Z5: 0 };
  }

  getPairedRecord() {
    if (!this.connected || !this.device) return null;
    return {
      id: this.device.id,
      name: this.device.name,
      shortName: this.device.shortName,
      brand: this.device.brand,
      model: this.device.model,
      device_type: this.device.type,
      protocol: this.device.protocol,
      battery_pct: this.batteryPct,
      fw_version: this.fwVersion,
      connection_mode: this.mode,
      haptics_enabled: this.hapticsEnabled,
      tunnel_guard_enabled: this.tunnelGuardEnabled,
      paired_at: new Date().toISOString(),
    };
  }

  connectSimulated(deviceId = 'xiaomi-band-9-active', savedMeta = null) {
    const meta = getWearableCatalogItem(deviceId);
    this.device = meta;
    this.connected = true;
    this.mode = 'sim_ble';
    this.hasRealCadence = false;
    this.batteryPct = savedMeta?.battery_pct ?? 92;
    this.fwVersion = savedMeta?.fw_version ?? 'v1.2.48';
    this.hapticsEnabled = savedMeta?.haptics_enabled ?? true;
    this.tunnelGuardEnabled = savedMeta?.tunnel_guard_enabled ?? true;
    this.hrBpm = 68;
    this.spo2Pct = 98;
    this.cadenceSpm = 0;
    this.hrZone = classifyHrZone(this.hrBpm, this.maxHr);
    this.onUpdate(this.snapshot());
    return this.getPairedRecord();
  }

  async connectRealBle(preferredDeviceId = 'xiaomi-band-9-active') {
    if (typeof navigator === 'undefined' || !navigator.bluetooth) {
      return {
        ok: false,
        reason: 'Web Bluetooth unavailable in this browser/origin. Use Chrome on HTTPS/localhost or tap Pair Band 9 Active (Sim BLE).',
      };
    }

    try {
      const bleDevice = await navigator.bluetooth.requestDevice({
        filters: [
          { services: ['heart_rate'] },
          { namePrefix: 'Xiaomi' },
          { namePrefix: 'Mi Smart Band' },
          { namePrefix: 'Smart Band 9' },
        ],
        optionalServices: [
          'heart_rate',
          'running_speed_and_cadence',
          'battery_service',
          'immediate_alert',
          0xfe95,
        ],
      });

      this.bleDevice = bleDevice;
      bleDevice.addEventListener('gattserverdisconnected', () => {
        this.disconnect();
      });

      const server = await bleDevice.gatt.connect();
      this.hasRealCadence = false;
      this.alertChar = null;

      // Heart Rate (0x180D / 0x2A37)
      try {
        const hrSvc = await server.getPrimaryService('heart_rate');
        const hrChar = await hrSvc.getCharacteristic('heart_rate_measurement');
        await hrChar.startNotifications();
        hrChar.addEventListener('characteristicvaluechanged', (ev) => {
          const parsed = parseHeartRateMeasurement(ev.target.value);
          if (parsed && parsed.bpm > 0) {
            this.hrBpm = parsed.bpm;
            this.hrZone = classifyHrZone(parsed.bpm, this.maxHr);
            this.onUpdate(this.snapshot());
          }
        });
      } catch (_err) {
        // Device may require Mi Fitness Heart Rate Sharing enabled
      }

      // Running Speed & Cadence (0x1814 / 0x2A53)
      try {
        const rscSvc = await server.getPrimaryService('running_speed_and_cadence');
        const rscChar = await rscSvc.getCharacteristic('rsc_measurement');
        await rscChar.startNotifications();
        this.hasRealCadence = true;
        rscChar.addEventListener('characteristicvaluechanged', (ev) => {
          const parsed = parseRscMeasurement(ev.target.value);
          if (parsed) {
            this.cadenceSpm = parsed.cadenceSpm;
            this.onUpdate(this.snapshot());
          }
        });
      } catch (_err) {
        // Optional on bands that broadcast HR only
      }

      // Battery Level (0x180F / 0x2A19)
      try {
        const batSvc = await server.getPrimaryService('battery_service');
        const batChar = await batSvc.getCharacteristic('battery_level');
        const batVal = await batChar.readValue();
        this.batteryPct = batVal.getUint8(0);
      } catch (_err) {
        this.batteryPct = 90;
      }

      // Immediate Alert (0x1802 / 0x2A06) for wrist haptic buzz
      try {
        const alertSvc = await server.getPrimaryService('immediate_alert');
        this.alertChar = await alertSvc.getCharacteristic('alert_level');
      } catch (_err) {
        this.alertChar = null;
      }

      const fallbackMeta = getWearableCatalogItem(preferredDeviceId);
      this.device = {
        ...fallbackMeta,
        name: bleDevice.name || fallbackMeta.name,
      };
      this.connected = true;
      this.mode = 'web_ble';
      this.onUpdate(this.snapshot());
      return { ok: true, device: this.getPairedRecord() };
    } catch (err) {
      return { ok: false, reason: err?.message || 'Bluetooth pairing canceled' };
    }
  }

  disconnect() {
    try {
      if (this.bleDevice?.gatt?.connected) {
        this.bleDevice.gatt.disconnect();
      }
    } catch (_err) {
      // Ignore disconnect race
    }
    this.connected = false;
    this.mode = 'none';
    this.bleDevice = null;
    this.alertChar = null;
    this.hrBpm = 0;
    this.cadenceSpm = 0;
    this.hasRealCadence = false;
    this.hrZone = classifyHrZone(0, this.maxHr);
    this.onUpdate(this.snapshot());
  }

  stepTelemetry(dtSec, speedMps, runState, uphillDelta = 0) {
    if (!this.connected) return this.snapshot();
    const dt = Math.max(0.05, Number(dtSec) || 0.25);
    const speed = Math.max(0, Number(speedMps) || 0);

    // Update synthetic physiological model when in sim_ble (or fill cadence if real BLE lacks 0x1814)
    if (this.mode === 'sim_ble') {
      let targetHr = 66;
      if (speed >= 3.9) targetHr = 176;
      else if (speed >= 3.2) targetHr = 162;
      else if (speed >= 2.4) targetHr = 144;
      else if (speed >= 1.5) targetHr = 124;
      else if (speed >= 0.6) targetHr = 96;
      else if (runState === 'AUTO_PAUSED' || runState === 'MANUAL_PAUSED' || runState === 'AUTO_STOP_COUNTDOWN') {
        targetHr = Math.max(82, this.hrBpm - 2.2);
      }

      if (uphillDelta > 0) targetHr = Math.min(this.maxHr, targetHr + Math.min(8, uphillDelta * 1.4));
      const alpha = speed > 0.5 ? 0.08 : 0.045;
      const microJitter = Math.sin(Date.now() * 0.004) * 0.7;
      this.hrBpm = Math.round(Math.max(54, Math.min(this.maxHr, this.hrBpm + (targetHr - this.hrBpm) * alpha + microJitter * 0.2)));
      this.hrZone = classifyHrZone(this.hrBpm, this.maxHr);
      this.spo2Pct = this.hrBpm > 170 ? 97 : 98;
    }

    if (this.mode === 'sim_ble' || !this.hasRealCadence) {
      let targetCad = 0;
      if (speed >= 4.0) targetCad = 186;
      else if (speed >= 3.2) targetCad = 176;
      else if (speed >= 2.4) targetCad = 164;
      else if (speed >= 1.5) targetCad = 154;
      else if (speed >= 0.6) targetCad = 96;
      this.cadenceSpm = targetCad === 0
        ? Math.max(0, Math.round(this.cadenceSpm * 0.55))
        : Math.round(this.cadenceSpm + (targetCad - this.cadenceSpm) * 0.35);
    }

    if (runState === 'RECORDING') {
      if (this.hrBpm > 0) {
        this.hrSamples.push(this.hrBpm);
        if (this.hrBpm > this.maxHrSeen) this.maxHrSeen = this.hrBpm;
        const zId = this.hrZone.id;
        this.zoneSeconds[zId] = (this.zoneSeconds[zId] || 0) + dt;
      }
      if (this.cadenceSpm > 0) {
        this.cadenceSamples.push(this.cadenceSpm);
      }
    }

    return this.snapshot();
  }

  async triggerWristHaptic(cueType = 'split', label = 'Wrist Buzz') {
    if (!this.connected || !this.hapticsEnabled) return false;
    this.lastBuzzLabel = label;
    this.lastBuzzAt = Date.now();

    // Send Bluetooth SIG Immediate Alert level (1 = mild alert, 2 = high alert) if supported
    if (this.alertChar) {
      try {
        const level = cueType === 'stop' || cueType === 'pb' ? 2 : 1;
        await this.alertChar.writeValueWithoutResponse(new Uint8Array([level]));
      } catch (_err) {
        // Ignore unsupported write
      }
    }

    // Companion phone haptic feedback when browser permits
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        const pattern = cueType === 'pb' ? [80, 50, 80, 50, 140] : cueType === 'stop' ? [120, 60, 120] : [60];
        navigator.vibrate(pattern);
      } catch (_err) {
        // Ignored on unsupported devices
      }
    }

    this.onHaptic({ cueType, label, deviceName: this.device?.shortName || 'Band' });
    this.onUpdate(this.snapshot());
    return true;
  }

  getRunWearableSummary() {
    if (!this.connected && this.hrSamples.length === 0) return null;
    const avgHr = this.hrSamples.length
      ? Math.round(this.hrSamples.reduce((a, b) => a + b, 0) / this.hrSamples.length)
      : (this.hrBpm || null);
    const maxHr = this.maxHrSeen || (this.hrBpm || null);
    const avgCad = this.cadenceSamples.length
      ? Math.round(this.cadenceSamples.reduce((a, b) => a + b, 0) / this.cadenceSamples.length)
      : (this.cadenceSpm || null);

    let dominantZone = this.hrZone?.id || 'Z2';
    let bestSec = -1;
    for (const [z, sec] of Object.entries(this.zoneSeconds)) {
      if (sec > bestSec) {
        bestSec = sec;
        dominantZone = z;
      }
    }

    return {
      wearable_id: this.device?.id || 'xiaomi-band-9-active',
      wearable_name: this.device?.name || 'Xiaomi Smart Band 9 Active',
      avg_hr_bpm: avgHr,
      max_hr_bpm: maxHr,
      avg_cadence_spm: avgCad,
      dominant_hr_zone: dominantZone,
      zone_seconds: { ...this.zoneSeconds },
    };
  }

  snapshot() {
    return {
      connected: this.connected,
      mode: this.mode,
      device: this.device,
      hrBpm: this.hrBpm,
      spo2Pct: this.spo2Pct,
      cadenceSpm: this.cadenceSpm,
      batteryPct: this.batteryPct,
      fwVersion: this.fwVersion,
      hrZone: this.hrZone,
      hapticsEnabled: this.hapticsEnabled,
      tunnelGuardEnabled: this.tunnelGuardEnabled,
      tunnelGuardOn: this.tunnelGuardEnabled,
      zoneSeconds: { ...this.zoneSeconds },
      isBuzzing: Date.now() - this.lastBuzzAt < 1100,
      lastBuzzLabel: this.lastBuzzLabel,
    };
  }
}
