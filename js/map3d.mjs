/**
 * Vibrun 3D OpenStreetMap Route Engine
 * Dual-mode renderer:
 *   1. Live MapLibre GL JS + OpenStreetMap tiles + AWS Terrarium 3D DEM terrain extrusion
 *   2. Zero-Dependency Offline 3D Topographic Canvas Mesh (drag to orbit, 2D/3D tilt, elevation ridges, pace ribbon, photo/video pins, fly-through replay)
 */

export class VibrunMap3D {
  constructor(container, options = {}) {
    this.container = container;
    this.is3D = options.is3D ?? true;
    this.mode = 'mesh'; // 'osm' | 'mesh'
    this.onModeChange = options.onModeChange || (() => {});
    this.route = [];
    this.pins = [];
    this.activeIdx = 0;

    // Interactive orbit camera state for offline 3D terrain mesh
    this.yaw = -0.58;
    this.pitch = 0.72; // radians: ~0.08 is top-down 2D, ~0.82 is rich 3D terrain angle
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.flyRaf = null;
    this.flyProgress = 0;
    this.isFlying = false;
    this.mapLibre = null;
    this.mapLibreReady = false;

    this._buildDom();
    this._bindInteractions();
    this._renderMesh();
  }

  _buildDom() {
    this.container.innerHTML = '';
    this.osmEl = document.createElement('div');
    this.osmEl.className = 'map-layer map-osm-layer';
    this.meshCanvas = document.createElement('canvas');
    this.meshCanvas.className = 'map-layer map-mesh-canvas';
    this.badgeEl = document.createElement('div');
    this.badgeEl.className = 'map-attribution-pill';
    this.badgeEl.textContent = '3D Topo Mesh · Offline Ready';

    this.container.appendChild(this.osmEl);
    this.container.appendChild(this.meshCanvas);
    this.container.appendChild(this.badgeEl);

    this._resize();
    this._resizeObserver = new ResizeObserver(() => {
      this._resize();
      if (this.mode === 'mesh') this._renderMesh();
      else if (this.mapLibre) this.mapLibre.resize();
    });
    this._resizeObserver.observe(this.container);
  }

  _resize() {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(260, Math.round(rect.width || 380));
    const h = Math.max(200, Math.round(rect.height || 300));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = w;
    this.height = h;
    this.meshCanvas.width = w * dpr;
    this.meshCanvas.height = h * dpr;
    this.meshCanvas.style.width = `${w}px`;
    this.meshCanvas.style.height = `${h}px`;
    this.ctx = this.meshCanvas.getContext('2d');
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _bindInteractions() {
    const startDrag = (x, y) => {
      this.dragging = true;
      this.lastX = x;
      this.lastY = y;
      this.stopFly();
    };
    const moveDrag = (x, y) => {
      if (!this.dragging || this.mode !== 'mesh') return;
      const dx = x - this.lastX;
      const dy = y - this.lastY;
      this.lastX = x;
      this.lastY = y;
      this.yaw += dx * 0.009;
      this.pitch = Math.max(0.12, Math.min(1.18, this.pitch + dy * 0.007));
      this._renderMesh();
    };
    const endDrag = () => {
      this.dragging = false;
    };

    this.meshCanvas.addEventListener('pointerdown', (e) => startDrag(e.clientX, e.clientY));
    window.addEventListener('pointermove', (e) => moveDrag(e.clientX, e.clientY));
    window.addEventListener('pointerup', endDrag);
  }

  setRoute(points = [], pins = []) {
    this.route = points || [];
    this.pins = pins || [];
    this.activeIdx = Math.max(0, this.route.length - 1);
    if (this.mode === 'osm' && this.mapLibreReady) {
      this._updateMapLibreSources();
    } else {
      this._renderMesh();
    }
  }

  setActiveIndex(idx) {
    this.activeIdx = Math.max(0, Math.min(idx, Math.max(0, this.route.length - 1)));
    if (this.mode === 'mesh') {
      this._renderMesh();
    } else if (this.mapLibreReady && this.route[this.activeIdx]) {
      this._updateBeaconOnly();
    }
  }

  setOfflineStatus(isOffline) {
    if (isOffline && this.mode === 'osm') {
      this.switchMode('mesh');
    }
  }

  toggle3D() {
    this.is3D = !this.is3D;
    if (this.mode === 'osm' && this.mapLibreReady) {
      this.mapLibre.easeTo({ pitch: this.is3D ? 58 : 0, bearing: this.is3D ? -22 : 0, duration: 550 });
    } else {
      this.pitch = this.is3D ? 0.72 : 0.12;
      this._renderMesh();
    }
    return this.is3D;
  }

  recenter() {
    this.stopFly();
    this.yaw = -0.58;
    this.pitch = this.is3D ? 0.72 : 0.12;
    if (this.mode === 'osm' && this.mapLibreReady) {
      this._fitMapLibreBounds();
    } else {
      this._renderMesh();
    }
  }

  switchMode(targetMode) {
    if (targetMode === 'osm') {
      if (!window.maplibregl || !navigator.onLine) {
        this.mode = 'mesh';
        this.osmEl.style.display = 'none';
        this.meshCanvas.style.display = 'block';
        this.badgeEl.textContent = !navigator.onLine
          ? 'Offline · 3D Topo Mesh'
          : '3D Topo Mesh (OSM Ready)';
        this._renderMesh();
        this.onModeChange('mesh', !window.maplibregl ? 'MapLibre unavailable — using built-in 3D terrain mesh' : 'Offline mode — showing local 3D terrain mesh');
        return 'mesh';
      }
      this.mode = 'osm';
      this.osmEl.style.display = 'block';
      this.meshCanvas.style.display = 'none';
      this.badgeEl.textContent = '© OpenStreetMap · 3D DEM';
      if (!this.mapLibre) {
        this._initMapLibre();
      } else {
        this.mapLibre.resize();
        this._updateMapLibreSources();
      }
      this.onModeChange('osm');
      return 'osm';
    }

    this.mode = 'mesh';
    this.osmEl.style.display = 'none';
    this.meshCanvas.style.display = 'block';
    this.badgeEl.textContent = '3D Topo Mesh · Offline Ready';
    this._renderMesh();
    this.onModeChange('mesh');
    return 'mesh';
  }

  toggleFly() {
    if (this.isFlying) {
      this.stopFly();
      return false;
    }
    if (this.route.length < 2) return false;
    this.isFlying = true;
    this.flyProgress = 0;
    const step = () => {
      if (!this.isFlying) return;
      this.flyProgress += 0.0065;
      if (this.flyProgress >= 1) {
        this.flyProgress = 0;
      }
      const idx = Math.floor(this.flyProgress * (this.route.length - 1));
      if (this.mode === 'mesh') {
        this.yaw += 0.006;
        this.activeIdx = idx;
        this._renderMesh();
      } else if (this.mapLibreReady) {
        const pt = this.route[idx];
        this.mapLibre.easeTo({
          center: [pt.lng, pt.lat],
          bearing: (this.flyProgress * 360) % 360,
          pitch: 62,
          zoom: 14.5,
          duration: 120,
        });
      }
      this.flyRaf = requestAnimationFrame(step);
    };
    this.flyRaf = requestAnimationFrame(step);
    return true;
  }

  stopFly() {
    this.isFlying = false;
    if (this.flyRaf) {
      cancelAnimationFrame(this.flyRaf);
      this.flyRaf = null;
    }
  }

  _initMapLibre() {
    const center = this.route[0] ? [this.route[0].lng, this.route[0].lat] : [116.1055, -8.5832];
    const map = new window.maplibregl.Map({
      container: this.osmEl,
      center,
      zoom: 13.5,
      pitch: this.is3D ? 58 : 0,
      bearing: -22,
      attributionControl: false,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '© OpenStreetMap contributors',
          },
          terrarium: {
            type: 'raster-dem',
            tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
            tileSize: 256,
            encoding: 'terrarium',
            maxzoom: 14,
          },
        },
        layers: [
          {
            id: 'osm-base',
            type: 'raster',
            source: 'osm',
            paint: { 'raster-brightness-max': 0.72, 'raster-contrast': 0.18, 'raster-saturation': -0.55 },
          },
        ],
        terrain: { source: 'terrarium', exaggeration: 1.5 },
      },
    });

    map.on('load', () => {
      this.mapLibreReady = true;
      map.addSource('vibrun-route', { type: 'geojson', data: this._routeGeoJSON() });
      map.addLayer({
        id: 'vibrun-route-glow',
        type: 'line',
        source: 'vibrun-route',
        paint: { 'line-color': '#D7FF2F', 'line-width': 9, 'line-opacity': 0.25 },
      });
      map.addLayer({
        id: 'vibrun-route-line',
        type: 'line',
        source: 'vibrun-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#D7FF2F', 'line-width': 4 },
      });
      map.addSource('vibrun-beacon', { type: 'geojson', data: this._beaconGeoJSON() });
      map.addLayer({
        id: 'vibrun-beacon-dot',
        type: 'circle',
        source: 'vibrun-beacon',
        paint: {
          'circle-radius': 7,
          'circle-color': '#FF5722',
          'circle-stroke-color': '#F4F4F0',
          'circle-stroke-width': 2.5,
        },
      });
      map.addSource('vibrun-pins', { type: 'geojson', data: this._pinsGeoJSON() });
      map.addLayer({
        id: 'vibrun-pins-dot',
        type: 'circle',
        source: 'vibrun-pins',
        paint: {
          'circle-radius': 6,
          'circle-color': '#2CE5C2',
          'circle-stroke-color': '#090A0C',
          'circle-stroke-width': 2,
        },
      });
      this._fitMapLibreBounds();
    });

    map.on('error', () => {
      // Seamless fallback to offline 3D canvas if OSM tiles cannot load
      if (this.mode === 'osm' && !this.mapLibreReady) {
        this.switchMode('mesh');
      }
    });

    this.mapLibre = map;
  }

  _routeGeoJSON() {
    return {
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: this.route.map((p) => [p.lng, p.lat]),
      },
    };
  }

  _beaconGeoJSON() {
    const pt = this.route[this.activeIdx] || this.route[0];
    return {
      type: 'FeatureCollection',
      features: pt
        ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: [pt.lng, pt.lat] } }]
        : [],
    };
  }

  _pinsGeoJSON() {
    return {
      type: 'FeatureCollection',
      features: this.pins
        .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
        .map((p) => ({
          type: 'Feature',
          properties: { type: p.type, label: p.label },
          geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
        })),
    };
  }

  _updateMapLibreSources() {
    if (!this.mapLibreReady) return;
    const r = this.mapLibre.getSource('vibrun-route');
    if (r) r.setData(this._routeGeoJSON());
    const p = this.mapLibre.getSource('vibrun-pins');
    if (p) p.setData(this._pinsGeoJSON());
    this._updateBeaconOnly();
    this._fitMapLibreBounds();
  }

  _updateBeaconOnly() {
    const b = this.mapLibre.getSource('vibrun-beacon');
    if (b) b.setData(this._beaconGeoJSON());
  }

  _fitMapLibreBounds() {
    if (!this.mapLibreReady || this.route.length < 2) return;
    let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
    for (const p of this.route) {
      if (p.lng < minLng) minLng = p.lng;
      if (p.lng > maxLng) maxLng = p.lng;
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
    }
    this.mapLibre.fitBounds([[minLng, minLat], [maxLng, maxLat]], {
      padding: 46,
      pitch: this.is3D ? 58 : 0,
      duration: 500,
    });
  }

  _project(nx, ny, nz) {
    // Rotate around Z (yaw), then tilt by pitch for clean isometric-perspective 3D
    const cy = Math.cos(this.yaw);
    const sy = Math.sin(this.yaw);
    const rx = nx * cy - ny * sy;
    const ry = nx * sy + ny * cy;

    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const py = ry * cp - nz * sp;
    const depth = ry * sp + nz * cp;

    const scale = Math.min(this.width, this.height) * 0.43;
    const persp = 1 / (1 + depth * 0.16);
    return {
      x: this.width * 0.5 + rx * scale * persp,
      y: this.height * 0.55 + py * scale * persp,
      depth,
    };
  }

  _renderMesh() {
    const ctx = this.ctx;
    if (!ctx) return;
    const w = this.width;
    const h = this.height;
    const isLight = document.documentElement.dataset.theme === 'light';

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    if (isLight) {
      bg.addColorStop(0, '#E8ECE6');
      bg.addColorStop(1, '#DCE1D8');
    } else {
      bg.addColorStop(0, '#0E1216');
      bg.addColorStop(1, '#090A0C');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Draw OSM-style street & elevation contour wireframe mesh
    const gridN = 14;
    const elevAt = (gx, gy) => {
      const r2 = gx * gx + gy * gy;
      const hill = Math.exp(-r2 * 1.45) * 0.42;
      const ridge = 0.20 * Math.sin(gx * 2.5 + 0.4) * Math.cos(gy * 2.1 - 0.3);
      return Math.max(0, (hill + ridge + 0.08) * (this.is3D ? 1.0 : 0.0));
    };

    ctx.lineWidth = 1;
    // Grid lines (X & Y)
    for (let i = 0; i <= gridN; i++) {
      const u = (i / gridN) * 2 - 1;
      ctx.beginPath();
      for (let j = 0; j <= gridN; j++) {
        const v = (j / gridN) * 2 - 1;
        const p = this._project(u, v, elevAt(u, v));
        if (j === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = isLight ? 'rgba(20, 28, 22, 0.10)' : 'rgba(44, 229, 194, 0.12)';
      ctx.stroke();

      ctx.beginPath();
      for (let j = 0; j <= gridN; j++) {
        const v = (j / gridN) * 2 - 1;
        const p = this._project(v, u, elevAt(v, u));
        if (j === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = isLight ? 'rgba(20, 28, 22, 0.08)' : 'rgba(255, 255, 255, 0.06)';
      ctx.stroke();
    }

    // Subtle 3D extruded building blocks (OSM minimalist flavor)
    const blocks = [
      { x: -0.45, y: -0.35, h: 0.14 },
      { x: 0.35, y: -0.42, h: 0.18 },
      { x: -0.22, y: 0.38, h: 0.12 },
      { x: 0.52, y: 0.28, h: 0.16 },
    ];
    for (const b of blocks) {
      const z0 = elevAt(b.x, b.y);
      const z1 = z0 + (this.is3D ? b.h : 0);
      const base = this._project(b.x, b.y, z0);
      const top = this._project(b.x, b.y, z1);
      ctx.strokeStyle = isLight ? 'rgba(20,24,20,0.22)' : 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(top.x, top.y);
      ctx.stroke();
      ctx.fillStyle = isLight ? 'rgba(20,24,20,0.12)' : 'rgba(215,255,47,0.12)';
      ctx.fillRect(top.x - 6, top.y - 4, 12, 8);
    }

    if (this.route.length < 2) {
      ctx.fillStyle = isLight ? '#555' : '#8A8F99';
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText('Arm or start run to trace 3D route', 16, h - 18);
      return;
    }

    // Normalize route lat/lng/alt to [-0.82, 0.82] cube
    let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity, minAlt = Infinity, maxAlt = -Infinity;
    for (const p of this.route) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lng < minLng) minLng = p.lng;
      if (p.lng > maxLng) maxLng = p.lng;
      if (p.alt_m < minAlt) minAlt = p.alt_m;
      if (p.alt_m > maxAlt) maxAlt = p.alt_m;
    }
    const spanLat = Math.max(0.002, maxLat - minLat);
    const spanLng = Math.max(0.002, maxLng - minLng);
    const spanAlt = Math.max(20, maxAlt - minAlt);
    const norm = (p) => {
      const nx = ((p.lng - minLng) / spanLng - 0.5) * 1.48;
      const ny = ((p.lat - minLat) / spanLat - 0.5) * -1.48;
      const nz = this.is3D ? (0.14 + ((p.alt_m - minAlt) / spanAlt) * 0.56) : 0.02;
      return { nx, ny, nz };
    };

    const projRoute = this.route.map((pt) => {
      const n = norm(pt);
      return {
        pt,
        ground: this._project(n.nx, n.ny, 0),
        elev: this._project(n.nx, n.ny, n.nz),
      };
    });

    // Elevation curtain ribbon (shows 3D height unmistakably!)
    if (this.is3D) {
      ctx.beginPath();
      for (let i = 0; i < projRoute.length; i++) {
        const pr = projRoute[i];
        if (i === 0) ctx.moveTo(pr.elev.x, pr.elev.y);
        else ctx.lineTo(pr.elev.x, pr.elev.y);
      }
      for (let i = projRoute.length - 1; i >= 0; i--) {
        const pr = projRoute[i];
        ctx.lineTo(pr.ground.x, pr.ground.y);
      }
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, h * 0.2, 0, h * 0.85);
      grad.addColorStop(0, 'rgba(215, 255, 47, 0.28)');
      grad.addColorStop(1, 'rgba(44, 229, 194, 0.03)');
      ctx.fillStyle = grad;
      ctx.fill();
    }

    // Ground shadow line
    ctx.beginPath();
    projRoute.forEach((pr, i) => {
      if (i === 0) ctx.moveTo(pr.ground.x, pr.ground.y);
      else ctx.lineTo(pr.ground.x, pr.ground.y);
    });
    ctx.strokeStyle = isLight ? 'rgba(0,0,0,0.16)' : 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Main pace-colored 3D route polyline
    const paceMin = Math.min(...this.route.map((p) => p.pace_sec_km || 300));
    const paceMax = Math.max(paceMin + 20, ...this.route.map((p) => p.pace_sec_km || 300));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < projRoute.length; i++) {
      const a = projRoute[i - 1].elev;
      const b = projRoute[i].elev;
      const ratio = ((projRoute[i].pt.pace_sec_km || paceMin) - paceMin) / (paceMax - paceMin);
      // Fast = Volt (#D7FF2F), Moderate = Cyan (#2CE5C2), Climb/Slow = Ember (#FF5722)
      ctx.strokeStyle = ratio < 0.35 ? '#D7FF2F' : ratio < 0.72 ? '#2CE5C2' : '#FF5722';
      ctx.lineWidth = i <= this.activeIdx ? 4.2 : 2.2;
      ctx.globalAlpha = i <= this.activeIdx ? 1 : 0.35;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Media photo/video pins along 3D route
    for (const pin of this.pins) {
      const n = norm({
        lat: pin.lat ?? this.route[0].lat,
        lng: pin.lng ?? this.route[0].lng,
        alt_m: pin.alt_m ?? this.route[0].alt_m,
      });
      const top = this._project(n.nx, n.ny, n.nz + 0.14);
      const base = this._project(n.nx, n.ny, n.nz);
      ctx.strokeStyle = '#2CE5C2';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(top.x, top.y);
      ctx.stroke();
      ctx.fillStyle = pin.type === 'VIDEO' ? '#FF5722' : '#2CE5C2';
      ctx.beginPath();
      ctx.arc(top.x, top.y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090A0C';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Active runner pulsing beacon
    const active = projRoute[Math.min(this.activeIdx, projRoute.length - 1)];
    if (active) {
      ctx.beginPath();
      ctx.arc(active.elev.x, active.elev.y, 12, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 87, 34, 0.28)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(active.elev.x, active.elev.y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#FF5722';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#F4F4F0';
      ctx.stroke();
    }

    // Subtle elevation readout HUD
    const high = Math.round(maxAlt);
    const low = Math.round(minAlt);
    ctx.fillStyle = isLight ? 'rgba(20,24,20,0.75)' : 'rgba(244,244,240,0.72)';
    ctx.font = '600 10px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`ELEV ${low}m – ${high}m · ${this.is3D ? '3D DRAG TO ORBIT' : '2D TOP'}`, 12, h - 12);
  }

  destroy() {
    this.stopFly();
    if (this._resizeObserver) this._resizeObserver.disconnect();
    if (this.mapLibre) this.mapLibre.remove();
  }
}
