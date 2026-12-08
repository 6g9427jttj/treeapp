// Visual ground tracker: finds out how far the phone has walked, without any library.
//
// The sensors tell us where the phone points, but not where it is. So we follow small
// patches of the ground in the camera picture. Every patch lies on the ground plane
// (the camera height is assumed), so where it shows up next gives the camera position.
// Features are picked fresh in every frame and followed for one step only, and the
// position is the median over many patches, so a foot or a passer-by does not matter.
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

export function createTracker({ height = 1.4 } = {}) {
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const anchor = { x: 0, z: 0 }; // best estimate, updated every frame
  const pos = { x: 0, z: 0 };    // published position, moves in steps of at least HOLD
  const vel = { x: 0, z: 0 };    // walking speed in m/s, used to guess where patches will be
  const sad = new Float32Array((2 * RANGE + 1) ** 2);
  let prev = null, H = 0, aspect = 1;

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
  function project(m, tanV, cx, cz, px, pz) {
    const dx = px - cx, dy = -height, dz = pz - cz;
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

  // Patches in the lower part of the picture, each pinned to a point on the ground.
  function pick(gray, m, tanV) {
    const feats = [];
    for (let v = HALF + 1; v < H - HALF - 1; v += CELL) for (let u = HALF + 1; u < W - HALF - 1; u += CELL) {
      const r = rayAt(m, u, v, tanV), len = Math.hypot(r[0], r[1], r[2]);
      if (r[1] / len > -MIN_BELOW) continue;
      const s = -height / r[1];
      if (s * len > MAX_REACH) continue;
      const score = texture(gray, u, v);
      if (score >= MIN_TEXTURE) feats.push({ u, v, x: anchor.x + s * r[0], z: anchor.z + s * r[2], score });
    }
    return feats.sort((a, b) => b.score - a.score).slice(0, MAX_PATCHES);
  }

  // Find a patch of the old picture in the new one. Returns the new [u, v] or null.
  function match(a, b, f, pu, pv) {
    const n = 2 * RANGE + 1;
    let best = Infinity, bi = 0, sum = 0;
    for (let dy = -RANGE; dy <= RANGE; dy++) for (let dx = -RANGE; dx <= RANGE; dx++) {
      let s = 0;
      for (let y = -HALF; y <= HALF; y++) {
        const ia = (f.v + y) * W + f.u - HALF, ib = (pv + dy + y) * W + pu + dx - HALF;
        for (let x = 0; x <= 2 * HALF; x++) s += Math.abs(a[ia + x] - b[ib + x]);
      }
      const k = (dy + RANGE) * n + dx + RANGE;
      sad[k] = s; sum += s;
      if (s < best) { best = s; bi = k; }
    }
    const bx = bi % n, by = (bi - bx) / n;
    if (bx === 0 || by === 0 || bx === n - 1 || by === n - 1) return null; // minimum at the edge: unreliable
    if (best / 121 > 25 || best > 0.65 * sum / sad.length) return null;   // poor or ambiguous match
    const sub = (l, c, r) => { const d = l - 2 * c + r; return d > 1e-6 ? Math.max(-0.5, Math.min(0.5, 0.5 * (l - r) / d)) : 0; };
    return [pu + bx - RANGE + sub(sad[bi - 1], best, sad[bi + 1]), pv + by - RANGE + sub(sad[bi - n], best, sad[bi + n])];
  }

  const median = (a) => [...a].sort((p, q) => p - q)[a.length >> 1];
  // Angle between two camera orientations.
  const turn = (a, b) => {
    let tr = 0;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) tr += a[i * 4 + j] * b[i * 4 + j];
    return Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2)));
  };

  return {
    pos,
    reset() { anchor.x = anchor.z = pos.x = pos.z = vel.x = vel.z = 0; prev = null; },
    // Call about 15 times a second. source is the video, m the camera's matrixWorld.
    // Returns true when the position was refreshed from the picture.
    update(source, m, tanV, now = performance.now()) {
      const gray = grab(source);
      if (!gray) return false;
      let tracked = false;
      if (prev && prev.H === H && turn(prev.m, m) < MAX_TURN) {
        const dt = Math.min(0.25, (now - prev.t) / 1000);
        const cx = anchor.x + vel.x * dt, cz = anchor.z + vel.z * dt; // where we expect to be
        const xs = [], zs = [];
        for (const f of prev.feats) {
          const p = project(m, tanV, cx, cz, f.x, f.z);
          if (!p) continue;
          const pu = Math.round(p[0]), pv = Math.round(p[1]);
          if (pu < EDGE || pu > W - 1 - EDGE || pv < EDGE || pv > H - 1 - EDGE) continue;
          const hit = match(prev.gray, gray, f, pu, pv);
          if (!hit) continue;
          const r = rayAt(m, hit[0], hit[1], tanV);
          if (r[1] > -0.05) continue;
          const s = -height / r[1];
          xs.push(f.x - s * r[0]); zs.push(f.z - s * r[2]); // where the camera must be to see it there
        }
        if (xs.length >= 8) {
          const mx = median(xs), mz = median(zs);
          let sx = 0, sz = 0, n = 0;
          for (let i = 0; i < xs.length; i++) {
            if (Math.abs(xs[i] - mx) < 0.08 && Math.abs(zs[i] - mz) < 0.08) { sx += xs[i]; sz += zs[i]; n++; }
          }
          if (n >= 8 && n >= xs.length * 0.4 && Math.hypot(sx / n - anchor.x, sz / n - anchor.z) < 0.6) {
            if (dt > 0.02) { vel.x = 0.5 * vel.x + 0.5 * (sx / n - anchor.x) / dt; vel.z = 0.5 * vel.z + 0.5 * (sz / n - anchor.z) / dt; }
            anchor.x = sx / n; anchor.z = sz / n; tracked = true;
          }
        }
        if (!tracked) { vel.x *= 0.5; vel.z *= 0.5; }
      }
      if (Math.hypot(anchor.x - pos.x, anchor.z - pos.z) > HOLD) { pos.x = anchor.x; pos.z = anchor.z; }
      prev = { gray, m: Array.from(m), H, t: now, feats: pick(gray, m, tanV) };
      return tracked;
    },
  };
}
