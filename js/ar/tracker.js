// Visual ground tracker: finds out where the phone is, without any library.
//
// The sensors tell us where the phone points, but not where it is. So we remember small
// patches of the ground and their place in the world. Where a patch shows up now, seen along
// a known viewing direction, puts the camera on a line through that point. The lines of many
// patches cross at the camera: that gives the full position, including the height when you
// crouch or stand up.
//
// A patch is kept for as long as it can be found, always compared with the picture it was
// first seen in, so small errors do not add up from frame to frame. Before comparing, that
// first picture is redrawn as it should look from here (nearer, farther, turned or tilted).
// Lines that disagree with the rest are thrown out, so a foot or a passer-by does not matter.
// The start height is assumed (1.4 m); everything after that is measured.
//
// Works on any phone that can show the camera. Needs some texture on the ground
// (grass, gravel, pavement). On a blank floor it simply holds the last position.

const W = 128;          // analysis width in pixels, the height follows the screen shape
const HALF = 5;         // a patch is 11 x 11 pixels
const RANGE = 7;        // search +-7 px around where the sensors predict the patch
const EDGE = HALF + RANGE;
const CELL = 12;        // one candidate patch per 12 x 12 pixels
const MAX_PATCHES = 70;
const MIN_BELOW = 0.17; // only ground seen at least ~10 degrees below the horizon
const MAX_REACH = 6;    // metres. Farther ground hardly moves in the picture
const MIN_TEXTURE = 3;  // flat, blank areas cannot be followed
const MAX_TURN = 0.2;   // rad between two frames. Faster turns are too blurry
const HOLD = 0.01;      // metres. Smaller shifts are treated as noise
const MIN_HEIGHT = 0.1, MAX_HEIGHT = 2.6;
const PRIOR = 0.005;    // weak pull towards the expected position, keeps the solution calm
const MAX_ERROR = 22;   // mean grey difference above which a match is rejected

export function createTracker({ height = 1.4 } = {}) {
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const anchor = { x: 0, y: height, z: 0 }; // best estimate, updated every frame
  const pos = { x: 0, y: height, z: 0 };    // published position, moves in steps of at least HOLD
  const vel = { x: 0, y: 0, z: 0 };         // speed in m/s, used to guess where patches will be
  const sad = new Float32Array((2 * RANGE + 1) ** 2);
  const tpl = new Float32Array((2 * HALF + 1) ** 2);
  let prev = null, feats = [], H = 0, aspect = 1;

  // The camera picture, cropped like the screen shows it (object-fit: cover), as grey values.
  function grab(source) {
    const sw = source.videoWidth || source.width, sh = source.videoHeight || source.height;
    if (!sw || !sh) return null;
    H = Math.round(W * innerHeight / innerWidth);
    aspect = W / H;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const k = Math.max(W / sw, H / sh);
    g.drawImage(source, (W - sw * k) / 2, (H - sh * k) / 2, sw * k, sh * k);
    const px = g.getImageData(0, 0, W, H).data, gray = new Uint8Array(W * H);
    for (let i = 0, j = 0; i < gray.length; i++, j += 4) gray[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;
    return gray;
  }

  // m is the camera's matrixWorld (column-major). Camera space looks down -z.
  function rayAt(m, u, v, tanV) {
    const x = ((u + 0.5) / W * 2 - 1) * tanV * aspect, y = (1 - (v + 0.5) / H * 2) * tanV;
    return [m[0] * x + m[4] * y - m[8], m[1] * x + m[5] * y - m[9], m[2] * x + m[6] * y - m[10]];
  }

  // Where a ground point appears in the picture, or null when it is behind the camera.
  function project(m, tanV, c, px, pz) {
    const dx = px - c.x, dy = -c.y, dz = pz - c.z;
    const z = -(m[8] * dx + m[9] * dy + m[10] * dz);
    if (z < 0.2) return null;
    const x = m[0] * dx + m[1] * dy + m[2] * dz, y = m[4] * dx + m[5] * dy + m[6] * dz;
    return [(x / z / (tanV * aspect) + 1) / 2 * W - 0.5, (1 - y / z / tanV) / 2 * H - 0.5];
  }

  const texture = (gray, u, v) => {
    let sum = 0;
    for (let y = -HALF; y < HALF; y += 2) for (let x = -HALF; x < HALF; x += 2) {
      const i = (v + y) * W + u + x;
      sum += Math.abs(gray[i] - gray[i + 1]) + Math.abs(gray[i] - gray[i + W]);
    }
    return sum / 25;
  };

  // Add new patches in the lower part of the picture, where none is being followed yet.
  // Each is pinned to a point on the ground and remembers the picture it came from.
  function pick(gray, m, tanV) {
    const view = { gray, m: Array.from(m), c: { ...anchor } };
    const cell = (u, v) => `${Math.floor(u / CELL)} ${Math.floor(v / CELL)}`;
    const taken = new Set(feats.map((f) => cell(f.u, f.v)));
    const found = [];
    for (let v = HALF + 1; v < H - HALF - 1; v += CELL) for (let u = HALF + 1; u < W - HALF - 1; u += CELL) {
      if (taken.has(cell(u, v))) continue;
      const r = rayAt(m, u, v, tanV), len = Math.hypot(r[0], r[1], r[2]);
      if (r[1] / len > -MIN_BELOW) continue;
      const s = -anchor.y / r[1];
      if (s * len > MAX_REACH) continue;
      const score = texture(gray, u, v);
      if (score >= MIN_TEXTURE) found.push({ u, v, x: anchor.x + s * r[0], z: anchor.z + s * r[2], score, view, misses: 0 });
    }
    found.sort((a, b) => b.score - a.score);
    feats.push(...found.slice(0, Math.max(0, MAX_PATCHES - feats.length)));
  }

  // What the patch around pixel (pu, pv) should look like from camera position c,
  // drawn from the picture the feature was first seen in. Fills tpl, false if impossible.
  function warp(f, m, tanV, c, pu, pv) {
    const { gray, m: m0, c: c0 } = f.view;
    let k = 0, sum = 0;
    for (let y = -HALF; y <= HALF; y++) for (let x = -HALF; x <= HALF; x++) {
      const r = rayAt(m, pu + x, pv + y, tanV);
      if (r[1] > -0.02) return false;
      const s = -c.y / r[1];
      const q = project(m0, tanV, c0, c.x + s * r[0], c.z + s * r[2]);
      if (!q) return false;
      const u = Math.floor(q[0]), v = Math.floor(q[1]);
      if (u < 0 || v < 0 || u >= W - 1 || v >= H - 1) return false;
      const a = q[0] - u, b = q[1] - v, i = v * W + u;
      const value = (gray[i] * (1 - a) + gray[i + 1] * a) * (1 - b) + (gray[i + W] * (1 - a) + gray[i + W + 1] * a) * b;
      tpl[k++] = value;
      sum += value;
    }
    const mean = sum / k;
    for (let i = 0; i < k; i++) tpl[i] -= mean; // compare shapes, not brightness
    return true;
  }

  // Find tpl near (pu, pv) in the new picture. Returns the shift [du, dv] or null.
  function match(gray, pu, pv) {
    const n = 2 * RANGE + 1, side = 2 * HALF + 1, size = side * side;
    let best = Infinity, bi = 0, sum = 0;
    for (let dy = -RANGE; dy <= RANGE; dy++) for (let dx = -RANGE; dx <= RANGE; dx++) {
      const first = (pv + dy - HALF) * W + pu + dx - HALF;
      let mean = 0, s = 0;
      for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) mean += gray[first + y * W + x];
      mean /= size;
      for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) s += Math.abs(gray[first + y * W + x] - mean - tpl[y * side + x]);
      const k = (dy + RANGE) * n + dx + RANGE;
      sad[k] = s;
      sum += s;
      if (s < best) { best = s; bi = k; }
    }
    const bx = bi % n, by = (bi - bx) / n;
    if (bx === 0 || by === 0 || bx === n - 1 || by === n - 1) return null; // minimum at the edge: unreliable
    if (best / size > MAX_ERROR || best > 0.7 * sum / sad.length) return null; // poor or ambiguous match
    const sub = (l, c, r) => { const d = l - 2 * c + r; return d > 1e-6 ? Math.max(-0.5, Math.min(0.5, 0.5 * (l - r) / d)) : 0; };
    return [bx - RANGE + sub(sad[bi - 1], best, sad[bi + 1]), by - RANGE + sub(sad[bi - n], best, sad[bi + n])];
  }

  // The point closest to all the lines (each: a ground point p and a unit direction u),
  // with a weak pull towards `guess`. Solves the 3 x 3 normal equations.
  function crossing(lines, guess) {
    const A = [0, 0, 0, 0, 0, 0, 0, 0, 0], b = [0, 0, 0];
    for (const l of lines) {
      const [ux, uy, uz] = l.u;
      const m00 = 1 - ux * ux, m01 = -ux * uy, m02 = -ux * uz, m11 = 1 - uy * uy, m12 = -uy * uz, m22 = 1 - uz * uz;
      A[0] += m00; A[1] += m01; A[2] += m02; A[4] += m11; A[5] += m12; A[8] += m22;
      b[0] += m00 * l.x + m02 * l.z; b[1] += m01 * l.x + m12 * l.z; b[2] += m02 * l.x + m22 * l.z;
    }
    const w = PRIOR * lines.length;
    A[0] += w; A[4] += w; A[8] += w;
    b[0] += w * guess.x; b[1] += w * guess.y; b[2] += w * guess.z;
    A[3] = A[1]; A[6] = A[2]; A[7] = A[5];
    const det = A[0] * (A[4] * A[8] - A[5] * A[7]) - A[1] * (A[3] * A[8] - A[5] * A[6]) + A[2] * (A[3] * A[7] - A[4] * A[6]);
    if (Math.abs(det) < 1e-9) return null;
    const solve = (c) => { // Cramer's rule with column c replaced by b
      const M = A.slice();
      for (let r = 0; r < 3; r++) M[r * 3 + c] = b[r];
      return (M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6])) / det;
    };
    return { x: solve(0), y: solve(1), z: solve(2) };
  }
  // Distance from point c to a line.
  const miss = (c, l) => {
    const vx = c.x - l.x, vy = c.y, vz = c.z - l.z, d = vx * l.u[0] + vy * l.u[1] + vz * l.u[2];
    return Math.sqrt(Math.max(0, vx * vx + vy * vy + vz * vz - d * d));
  };

  // Angle between two camera orientations.
  const turn = (a, b) => {
    let tr = 0;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) tr += a[i * 4 + j] * b[i * 4 + j];
    return Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2)));
  };

  return {
    pos, vel,
    reset() {
      anchor.x = anchor.z = pos.x = pos.z = 0; anchor.y = pos.y = height;
      vel.x = vel.y = vel.z = 0; prev = null; feats = [];
    },
    // Call about 15 times a second. source is the video, m the camera's matrixWorld.
    // Returns true when the position was refreshed from the picture.
    update(source, m, tanV, now = performance.now()) {
      const gray = grab(source);
      if (!gray) return false;
      let tracked = false;
      if (prev && prev.H === H && turn(prev.m, m) < MAX_TURN) {
        const dt = Math.min(0.25, (now - prev.t) / 1000);
        const guess = { x: anchor.x + vel.x * dt, y: anchor.y + vel.y * dt, z: anchor.z + vel.z * dt }; // where we expect to be
        let lines = [];
        const kept = [];
        for (const f of feats) {
          const p = project(m, tanV, guess, f.x, f.z);
          if (!p) continue;
          const pu = Math.round(p[0]), pv = Math.round(p[1]);
          if (pu < EDGE || pu > W - 1 - EDGE || pv < EDGE || pv > H - 1 - EDGE) continue; // left the picture
          f.u = pu;
          f.v = pv;
          const shift = warp(f, m, tanV, guess, pu, pv) && match(gray, pu, pv);
          if (!shift) { if (++f.misses < 3) kept.push(f); continue; }
          const r = rayAt(m, p[0] + shift[0], p[1] + shift[1], tanV), len = Math.hypot(r[0], r[1], r[2]);
          if (r[1] / len > -0.05) continue;
          // the patch (x, 0, z) lies along this line from the camera
          lines.push({ f, x: f.x, z: f.z, u: [r[0] / len, r[1] / len, r[2] / len] });
        }
        let c = lines.length >= 8 ? crossing(lines, guess) : null;
        if (c) { // drop lines that miss the crossing, then solve again
          const d = lines.map((l) => miss(c, l)), sorted = [...d].sort((a, b) => a - b);
          const limit = Math.max(0.02, 2.5 * sorted[sorted.length >> 1]);
          lines = lines.filter((_, i) => d[i] < limit);
          c = lines.length >= 8 ? crossing(lines, guess) : null;
        }
        for (const l of lines) { l.f.misses = 0; kept.push(l.f); } // outliers are forgotten
        feats = kept;
        if (c && c.y > MIN_HEIGHT && c.y < MAX_HEIGHT && Math.hypot(c.x - anchor.x, c.y - anchor.y, c.z - anchor.z) < 0.6) {
          if (dt > 0.02) {
            vel.x = 0.5 * vel.x + 0.5 * (c.x - anchor.x) / dt;
            vel.y = 0.5 * vel.y + 0.5 * (c.y - anchor.y) / dt;
            vel.z = 0.5 * vel.z + 0.5 * (c.z - anchor.z) / dt;
          }
          anchor.x = c.x; anchor.y = c.y; anchor.z = c.z; tracked = true;
        }
        if (!tracked) { vel.x *= 0.5; vel.y *= 0.5; vel.z *= 0.5; }
      }
      if (Math.hypot(anchor.x - pos.x, anchor.y - pos.y, anchor.z - pos.z) > HOLD) { pos.x = anchor.x; pos.y = anchor.y; pos.z = anchor.z; }
      if (prev && prev.H !== H) feats = []; // the screen was turned
      pick(gray, m, tanV);
      prev = { m: Array.from(m), H, t: now };
      return tracked;
    },
  };
}
