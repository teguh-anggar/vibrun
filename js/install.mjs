/**
 * Vibrun Mobile Install Manager & Offline ISO/IEC 18004 QR Code Encoder
 * Supports Versions 1–5 (single-block ECC Level L, byte mode, up to 106 bytes)
 * Zero external dependencies — renders scannable QR codes completely offline.
 */

const QR_LEVEL_L_SPECS = [
  null,
  { version: 1, size: 21, dataBytes: 19, ecBytes: 7, align: [] },
  { version: 2, size: 25, dataBytes: 34, ecBytes: 10, align: [18] },
  { version: 3, size: 29, dataBytes: 55, ecBytes: 15, align: [22] },
  { version: 4, size: 33, dataBytes: 80, ecBytes: 20, align: [26] },
  { version: 5, size: 37, dataBytes: 108, ecBytes: 26, align: [30] },
];

// GF(256) log/exp tables for primitive polynomial 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

/**
 * ISO/IEC 18004 BCH(15,5) format info with mask pattern 0x5412.
 * Reference: computeFormatBits(0b01, 0) === 0x77c4 (ECC Level L, Mask 0).
 */
export function computeFormatBits(eccBits = 0b01, maskPattern = 0) {
  const data = ((eccBits & 0x03) << 3) | (maskPattern & 0x07);
  let rem = data << 10;
  const poly = 0x537;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) {
      rem ^= poly << (i - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function utf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') {
    return Array.from(new TextEncoder().encode(String(str)));
  }
  return Array.from(Buffer.from(String(str), 'utf8'));
}

function chooseSpec(byteLen) {
  for (let v = 1; v < QR_LEVEL_L_SPECS.length; v++) {
    const spec = QR_LEVEL_L_SPECS[v];
    // Byte mode header = 4 mode bits + 8 count bits = 12 bits -> max payload = dataBytes - 2 bytes
    if (byteLen <= spec.dataBytes - 2) return spec;
  }
  throw new Error(`URL too long for offline QR V1-V5 (${byteLen} bytes, max 106)`);
}

function buildCodewords(bytes, spec) {
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  // Mode indicator 0100 (Byte mode) + 8-bit character count (V1-V9)
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  // Terminator (up to 4 zero bits)
  const maxBits = spec.dataBytes * 8;
  const term = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < term; i++) bits.push(0);

  // Byte alignment
  while (bits.length % 8 !== 0) bits.push(0);

  const data = new Uint8Array(spec.dataBytes);
  let idx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
    data[idx++] = val;
  }

  // Pad codewords alternating 0xEC, 0x11
  const pads = [0xec, 0x11];
  let p = 0;
  while (idx < spec.dataBytes) {
    data[idx++] = pads[p % 2];
    p += 1;
  }

  const ecc = rsComputeEcc(data, spec.ecBytes);
  const full = new Uint8Array(data.length + ecc.length);
  full.set(data, 0);
  full.set(ecc, data.length);
  return full;
}

/**
 * Generate a boolean square matrix [row][col] for a QR code (ECC Level L, Mask 0).
 */
export function encodeQrMatrix(text) {
  const bytes = utf8Bytes(text);
  const spec = chooseSpec(bytes.length);
  const size = spec.size;

  const matrix = Array.from({ length: size }, () => Array(size).fill(false));
  const reserved = Array.from({ length: size }, () => Array(size).fill(false));

  const setFn = (r, c, dark) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      matrix[r][c] = Boolean(dark);
      reserved[r][c] = true;
    }
  };

  // Finder pattern + 1-module white separator
  const placeFinder = (top, left) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = top + r;
        const cc = left + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const inBorder = r === -1 || r === 7 || c === -1 || c === 7;
        const isOuter = r === 0 || r === 6 || c === 0 || c === 6;
        const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        setFn(rr, cc, !inBorder && (isOuter || isInner));
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Alignment pattern (Versions 2-5 single center at size - 7)
  for (const center of spec.align) {
    for (let r = -2; r <= 2; r++) {
      for (let c = -2; c <= 2; c++) {
        const isDark = Math.max(Math.abs(r), Math.abs(c)) === 2 || (r === 0 && c === 0);
        setFn(center + r, center + c, isDark);
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // Dark module
  setFn(4 * spec.version + 9, 8, true);

  // Reserve format info cells before data placement
  for (let i = 0; i <= 8; i++) {
    if (!reserved[8][i]) reserved[8][i] = true;
    if (!reserved[i][8]) reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    if (!reserved[8][size - 1 - i]) reserved[8][size - 1 - i] = true;
  }
  for (let i = 0; i < 7; i++) {
    if (!reserved[size - 1 - i][8]) reserved[size - 1 - i][8] = true;
  }

  // Zigzag 2-column upward/downward placement skipping column 6
  const codewords = buildCodewords(bytes, spec);
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (reserved[r][c]) continue;
        let bit = false;
        if (bitIdx < totalBits) {
          bit = ((codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx += 1;
        }
        // Apply Mask 0: (row + col) % 2 === 0
        if ((r + c) % 2 === 0) bit = !bit;
        matrix[r][c] = bit;
      }
    }
    upward = !upward;
  }

  // Place 15-bit format string (ECC L = 0b01, Mask = 0)
  const fmt = computeFormatBits(0b01, 0);
  const fmtBit = (i) => ((fmt >> i) & 1) === 1;

  // Copy 1 around top-left finder
  const tlCoords = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  for (let i = 0; i < 15; i++) {
    const [r, c] = tlCoords[i];
    matrix[r][c] = fmtBit(i);
  }

  // Copy 2 across bottom-left and top-right finders
  for (let i = 0; i < 7; i++) {
    matrix[size - 1 - i][8] = fmtBit(i);
  }
  for (let i = 0; i < 8; i++) {
    matrix[8][size - 8 + i] = fmtBit(7 + i);
  }

  return matrix;
}

export function renderQrToCanvas(canvas, text, options = {}) {
  if (!canvas) return false;
  const ctx = canvas.getContext('2d');
  const pxSize = options.size || 204;
  const quiet = options.quietModules ?? 4;
  const fg = options.fg || '#090A0C';
  const bg = options.bg || '#FFFFFF';

  try {
    const matrix = encodeQrMatrix(text);
    const n = matrix.length;
    const total = n + quiet * 2;
    const cell = Math.floor(pxSize / total);
    const actual = cell * total;
    const offset = Math.floor((pxSize - actual) / 2);

    canvas.width = pxSize;
    canvas.height = pxSize;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, pxSize, pxSize);

    ctx.fillStyle = fg;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (matrix[r][c]) {
          ctx.fillRect(offset + (c + quiet) * cell, offset + (r + quiet) * cell, cell, cell);
        }
      }
    }
    return true;
  } catch (_err) {
    canvas.width = pxSize;
    canvas.height = pxSize;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, pxSize, pxSize);
    ctx.fillStyle = '#333';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('URL too long for QR', pxSize / 2, pxSize / 2);
    return false;
  }
}

export class MobileInstallManager {
  constructor(options = {}) {
    this.onChange = options.onChange || (() => {});
    this.deferredPrompt = null;
    this.isInstalled = this.checkStandalone();
    this.isIos = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent || '');
    this.isAndroid = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent || '');
    this.isSecure = typeof window !== 'undefined' ? Boolean(window.isSecureContext) : false;

    if (typeof window !== 'undefined') {
      window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        this.deferredPrompt = e;
        this.onChange(this.snapshot());
      });
      window.addEventListener('appinstalled', () => {
        this.deferredPrompt = null;
        this.isInstalled = true;
        this.onChange(this.snapshot());
      });
    }
  }

  checkStandalone() {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.navigator?.standalone === true
    );
  }

  canPromptNative() {
    return Boolean(this.deferredPrompt);
  }

  async triggerNativeInstall() {
    if (!this.deferredPrompt) {
      return { outcome: 'manual_guide' };
    }
    this.deferredPrompt.prompt();
    const res = await this.deferredPrompt.userChoice;
    this.deferredPrompt = null;
    if (res?.outcome === 'accepted') {
      this.isInstalled = true;
    }
    this.onChange(this.snapshot());
    return { outcome: res?.outcome || 'dismissed' };
  }

  async resolveInstallUrl() {
    const fallback = typeof window !== 'undefined' ? window.location.href.split('#')[0] : 'https://teguh-anggar.github.io/vibrun/';
    if (typeof window === 'undefined') return fallback;
    const host = window.location.hostname;
    if (host === '127.0.0.1' || host === 'localhost') {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 1400);
        const res = await fetch('./api/lan-info', { signal: ctrl.signal });
        clearTimeout(t);
        if (res.ok) {
          const info = await res.json();
          if (info.https_enabled && info.https_url) return info.https_url;
          if (info.http_url) return info.http_url;
        }
      } catch (_err) {
        // Offline or static hosting — fall back to current URL
      }
    }
    return fallback;
  }

  snapshot() {
    return {
      isInstalled: this.isInstalled,
      canPromptNative: this.canPromptNative(),
      isIos: this.isIos,
      isAndroid: this.isAndroid,
      isSecure: this.isSecure,
      hasServiceWorker: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
    };
  }
}
