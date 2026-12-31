/**
 * Vibrun Direct In-App Camera Engine (Photo + Video + Minimalist Run Vibes Stat Overlay)
 * Uses real hardware getUserMedia + MediaRecorder when available.
 * Automatically falls back to a sleek animated synthetic run viewfinder (using canvas.captureStream(30))
 * so both Photo shutter and real WebM Video clip recording work smoothly on every device.
 */

export class VibrunCamera {
  constructor(elements) {
    this.modal = elements.modal;
    this.videoEl = elements.videoEl;
    this.canvasEl = elements.canvasEl;
    this.overlayPreview = elements.overlayPreview;
    this.recTimerEl = elements.recTimerEl;
    this.statusEl = elements.statusEl;
    this.shutterBtn = elements.shutterBtn;
    this.onCapture = elements.onCapture || (() => {});

    this.mode = 'PHOTO'; // 'PHOTO' | 'VIDEO'
    this.facingMode = 'environment';
    this.useOverlay = true;
    this.contextStats = null;
    this.stream = null;
    this.usingFallback = false;
    this.recorder = null;
    this.chunks = [];
    this.isRecording = false;
    this.recStartMs = 0;
    this.animRaf = null;
    this.timerInterval = null;
    this.phase = 0;
  }

  async open(contextStats = null, defaultMode = 'PHOTO') {
    this.contextStats = contextStats;
    this.mode = defaultMode;
    this._syncOverlayPreview();
    this.modal.classList.add('open');
    await this._startStream();
  }

  close() {
    if (this.isRecording) {
      this._stopVideoRecording();
    }
    this._stopStream();
    this.modal.classList.remove('open');
  }

  setMode(mode) {
    if (this.isRecording) return;
    this.mode = mode === 'VIDEO' ? 'VIDEO' : 'PHOTO';
    this.shutterBtn.classList.toggle('is-video', this.mode === 'VIDEO');
    this.statusEl.textContent = this.mode === 'VIDEO' ? 'Tap to record clip (max 15s)' : 'Tap shutter for instant shot';
  }

  toggleOverlay() {
    this.useOverlay = !this.useOverlay;
    this._syncOverlayPreview();
    return this.useOverlay;
  }

  async flipCamera() {
    if (this.isRecording) return;
    this.facingMode = this.facingMode === 'environment' ? 'user' : 'environment';
    if (!this.usingFallback) {
      await this._startStream();
    }
  }

  _syncOverlayPreview() {
    if (!this.overlayPreview) return;
    const s = this.contextStats;
    this.overlayPreview.style.display = this.useOverlay ? 'flex' : 'none';
    if (s) {
      const hrPart = s.hrLabel ? ` · ${s.hrLabel}` : '';
      this.overlayPreview.innerHTML = `
        <span class="ov-brand">VIBRUN</span>
        <span class="ov-stats">${s.distLabel} · ${s.paceLabel}${hrPart} · ${s.tierLabel}</span>
      `;
    } else {
      this.overlayPreview.innerHTML = `
        <span class="ov-brand">VIBRUN</span>
        <span class="ov-stats">RUN VIBES · IN-APP CAPTURE</span>
      `;
    }
  }

  async _startStream() {
    this._stopStream();
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera API unavailable');
      }
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: this.facingMode, width: { ideal: 720 }, height: { ideal: 960 } },
        audio: false,
      });
      this.usingFallback = false;
      this.videoEl.srcObject = this.stream;
      this.videoEl.style.display = 'block';
      this.canvasEl.style.display = 'none';
      await this.videoEl.play();
      this.statusEl.textContent = this.mode === 'VIDEO' ? 'Live camera ready · Video' : 'Live camera ready · Photo';
    } catch (_err) {
      this.usingFallback = true;
      this.videoEl.style.display = 'none';
      this.canvasEl.style.display = 'block';
      this.statusEl.textContent = 'Run Vibe Viewfinder active (no camera detected)';
      this._startSyntheticViewfinder();
    }
  }

  _stopStream() {
    if (this.animRaf) {
      cancelAnimationFrame(this.animRaf);
      this.animRaf = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
  }

  _startSyntheticViewfinder() {
    const c = this.canvasEl;
    c.width = 540;
    c.height = 720;
    const ctx = c.getContext('2d');

    const drawFrame = () => {
      this.phase += 0.035;
      const w = c.width;
      const h = c.height;

      // Golden-hour to dusk kinetic horizon sky
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.6);
      sky.addColorStop(0, '#0C1018');
      sky.addColorStop(0.55, '#1D2233');
      sky.addColorStop(1, '#FF6A3D');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Sun disc glow
      const sunY = h * 0.44 + Math.sin(this.phase * 0.4) * 6;
      const sunGlow = ctx.createRadialGradient(w * 0.5, sunY, 16, w * 0.5, sunY, 170);
      sunGlow.addColorStop(0, 'rgba(215, 255, 47, 0.72)');
      sunGlow.addColorStop(0.45, 'rgba(255, 87, 34, 0.25)');
      sunGlow.addColorStop(1, 'rgba(255, 87, 34, 0)');
      ctx.fillStyle = sunGlow;
      ctx.beginPath();
      ctx.arc(w * 0.5, sunY, 170, 0, Math.PI * 2);
      ctx.fill();

      // Mountain ridge silhouette
      ctx.fillStyle = '#0E1216';
      ctx.beginPath();
      ctx.moveTo(0, h * 0.58);
      for (let x = 0; x <= w; x += 24) {
        const y = h * 0.53 - Math.sin(x * 0.014 + 0.4) * 44 - Math.cos(x * 0.029) * 20;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      // Moving road perspective lines
      ctx.fillStyle = '#121418';
      ctx.fillRect(0, h * 0.58, w, h * 0.42);
      const vpX = w * 0.5;
      const vpY = h * 0.58;
      ctx.strokeStyle = 'rgba(215,255,47,0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(vpX, vpY);
      ctx.lineTo(w * 0.04, h);
      ctx.moveTo(vpX, vpY);
      ctx.lineTo(w * 0.96, h);
      ctx.stroke();

      // Dashed kinetic lane lines scrolling toward runner
      ctx.strokeStyle = 'rgba(244,244,240,0.65)';
      for (let i = 0; i < 6; i++) {
        const p = ((i / 6) + (this.phase * 0.14)) % 1;
        const y1 = vpY + p * p * (h - vpY);
        const y2 = vpY + Math.min(1, p + 0.08) * Math.min(1, p + 0.08) * (h - vpY);
        ctx.lineWidth = 1.5 + p * 4;
        ctx.beginPath();
        ctx.moveTo(vpX, y1);
        ctx.lineTo(vpX, y2);
        ctx.stroke();
      }

      if (this.useOverlay) {
        this._drawStatOverlay(ctx, w, h);
      }

      this.animRaf = requestAnimationFrame(drawFrame);
    };
    drawFrame();
  }

  _drawStatOverlay(ctx, w, h) {
    const s = this.contextStats;
    ctx.save();
    ctx.fillStyle = 'rgba(9, 10, 12, 0.58)';
    ctx.fillRect(28, h - 134, w - 56, 94);
    ctx.strokeStyle = '#D7FF2F';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, h - 134, w - 56, 94);

    ctx.fillStyle = '#D7FF2F';
    ctx.font = '800 18px system-ui, sans-serif';
    ctx.fillText('VIBRUN', 48, h - 102);

    ctx.fillStyle = '#F4F4F0';
    ctx.font = '700 28px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(s ? `${s.distLabel}   ${s.paceLabel}` : 'RUN VIBES · LIVE', 48, h - 62);

    ctx.fillStyle = 'rgba(244,244,240,0.72)';
    ctx.font = '600 13px system-ui, sans-serif';
    const extraHr = s?.hrLabel ? ` · ${s.hrLabel}` : '';
    ctx.fillText(s ? `${s.tierLabel} · ${s.timeLabel || 'LIVE'}${extraHr} · © OSM` : 'OFFLINE-READY IN-APP CAPTURE', 48, h - 42);
    ctx.restore();
  }

  async triggerShutter() {
    if (this.mode === 'PHOTO') {
      await this._capturePhoto();
    } else if (this.isRecording) {
      this._stopVideoRecording();
    } else {
      this._startVideoRecording();
    }
  }

  async _capturePhoto() {
    const out = document.createElement('canvas');
    const w = 540;
    const h = 720;
    out.width = w;
    out.height = h;
    const ctx = out.getContext('2d');

    if (this.usingFallback) {
      ctx.drawImage(this.canvasEl, 0, 0, w, h);
    } else {
      ctx.drawImage(this.videoEl, 0, 0, w, h);
      if (this.useOverlay) this._drawStatOverlay(ctx, w, h);
    }

    const dataUrl = out.toDataURL('image/jpeg', 0.86);
    const capture = {
      id: `med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'PHOTO',
      mime: 'image/jpeg',
      dataUrl,
      has_overlay: this.useOverlay,
      label: this.contextStats ? `Photo · ${this.contextStats.distLabel}` : 'In-app photo',
      distance_m: this.contextStats?.distance_m ?? 0,
      lat: this.contextStats?.lat ?? null,
      lng: this.contextStats?.lng ?? null,
      alt_m: this.contextStats?.alt_m ?? null,
      created_at: new Date().toISOString(),
    };
    this.onCapture(capture);
    this.close();
  }

  _startVideoRecording() {
    try {
      const targetStream = this.usingFallback ? this.canvasEl.captureStream(24) : this.stream;
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
        ? 'video/webm;codecs=vp8'
        : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : '';
      this.chunks = [];
      this.recorder = mimeType ? new MediaRecorder(targetStream, { mimeType }) : new MediaRecorder(targetStream);
      this.recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this.chunks.push(e.data);
      };
      this.recorder.onstop = () => {
        const blob = new Blob(this.chunks, { type: mimeType || 'video/webm' });
        const durSec = Math.max(1, Math.round((Date.now() - this.recStartMs) / 1000));
        // Poster thumbnail snapshot
        const posterCanvas = document.createElement('canvas');
        posterCanvas.width = 540;
        posterCanvas.height = 720;
        const pctx = posterCanvas.getContext('2d');
        pctx.drawImage(this.usingFallback ? this.canvasEl : this.videoEl, 0, 0, 540, 720);
        if (!this.usingFallback && this.useOverlay) this._drawStatOverlay(pctx, 540, 720);
        const posterUrl = posterCanvas.toDataURL('image/jpeg', 0.8);
        const videoUrl = URL.createObjectURL(blob);

        this.onCapture({
          id: `vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'VIDEO',
          mime: blob.type,
          blob,
          videoUrl,
          dataUrl: posterUrl,
          duration_sec: durSec,
          has_overlay: this.useOverlay,
          label: `Video ${durSec}s · ${this.contextStats?.distLabel || 'Clip'}`,
          distance_m: this.contextStats?.distance_m ?? 0,
          lat: this.contextStats?.lat ?? null,
          lng: this.contextStats?.lng ?? null,
          alt_m: this.contextStats?.alt_m ?? null,
          created_at: new Date().toISOString(),
        });
        this.close();
      };
      this.isRecording = true;
      this.recStartMs = Date.now();
      this.shutterBtn.classList.add('recording');
      this.recTimerEl.style.display = 'inline-flex';
      this.recTimerEl.textContent = '● 00:00';
      this.statusEl.textContent = 'Recording clip — GPS stays active!';
      this.recorder.start();

      this.timerInterval = setInterval(() => {
        const s = Math.floor((Date.now() - this.recStartMs) / 1000);
        this.recTimerEl.textContent = `● 00:${String(s).padStart(2, '0')}`;
        if (s >= 15) this._stopVideoRecording();
      }, 250);
    } catch (_err) {
      // Fallback: save poster frame tagged as clip if MediaRecorder unsupported
      this._capturePhoto();
    }
  }

  _stopVideoRecording() {
    if (!this.isRecording) return;
    this.isRecording = false;
    clearInterval(this.timerInterval);
    this.shutterBtn.classList.remove('recording');
    this.recTimerEl.style.display = 'none';
    if (this.recorder && this.recorder.state !== 'inactive') {
      this.recorder.stop();
    }
  }
}
