// Fish: a parametric body + fin generator coloured by a per-species pattern, a swim shader, and schooling.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { oceanify } from './ocean.js';
import { srand, rnd, rr, clamp, lerp, smoothstep } from './noise.js';
import { terrainY, rockPush } from './terrain.js';
import { registerThumb } from './thumbs.js';

const TAU = Math.PI * 2, _c = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- geometry
// A plate between rows of points (each row = array of Vector3). part/fin tags drive colour and animation.
function plate(rows, S, part, fin, swFn) {
  const pos = [], col = [], sw = [], af = [];
  const push = (p) => { pos.push(p.x, p.y, p.z); const c = S.color(p.x / S.len, p.y / (S.h * S.len), p.z / (S.w * S.len), part); col.push(c.r, c.g, c.b); sw.push(swFn(p)); af.push(fin); };
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < rows[r].length - 1; i++) {
    const a = rows[r][i], b = rows[r][i + 1], c = rows[r + 1][i], d = rows[r + 1][i + 1];
    push(a); push(b); push(c); push(b); push(d); push(c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('sw', new THREE.Float32BufferAttribute(sw, 1)); g.setAttribute('aFin', new THREE.Float32BufferAttribute(af, 1));
  g.computeVertexNormals(); return g;
}
const tailW = (S) => (p) => { const xn = p.x / S.len; return 0.05 + 0.95 * Math.pow(smoothstep(0.25, -0.5, xn), 1.6); };

export function fishGeometry(S) {
  const L = S.len, H = S.h * L, W = S.w * L, NX = S.nx || 48, NR = S.nr || 14;
  const hp = S.hProfile || ((t) => Math.max(S.ped ?? 0.1, Math.pow(Math.sin(Math.PI * Math.pow(t, S.taper ?? 0.85)), S.round ?? 0.7)));
  const wp = S.wProfile || ((t) => Math.max(0.08, Math.pow(Math.sin(Math.PI * Math.pow(t, 0.9)), 0.9)));
  const yOff = S.yOff || (() => 0);
  const xOf = (t) => (t - 0.5) * L;
  const topR = (t) => H / 2 * hp(t) * (S.topK ?? 1), botR = (t) => H / 2 * hp(t) * (S.botK ?? 1), sideR = (t) => W / 2 * wp(t);
  // body as a grid
  const rows = [];
  for (let i = 0; i <= NX; i++) {
    const t = i / NX, row = [];
    for (let j = 0; j <= NR; j++) {
      const a = j / NR * TAU, sy = Math.sin(a), cz = Math.cos(a);
      const ry = sy >= 0 ? topR(t) : botR(t);
      row.push(new THREE.Vector3(xOf(t), yOff(t) * H + ry * Math.sign(sy) * Math.pow(Math.abs(sy), 0.9), sideR(t) * cz));
    }
    rows.push(row);
  }
  // snout cap: collapse last row to a point
  const snout = new THREE.Vector3(L / 2 + 0.01 * L, yOff(1) * H, 0); rows.push(rows[NX].map(() => snout.clone()));
  const geos = [plate(rows, S, 'body', 0, tailW(S))];
  const yTop = (t) => yOff(t) * H + topR(t), yBot = (t) => yOff(t) * H - botR(t);
  // dorsal / anal
  const ridge = (f, part, sign, fin) => {
    const N = 18, base = [], tip = [];
    for (let i = 0; i <= N; i++) {
      const s = i / N, t = lerp(f.t0, f.t1, s), x = xOf(t), y = sign > 0 ? yTop(t) : yBot(t), h = f.h(s) * L * sign;
      base.push(new THREE.Vector3(x, y - sign * 0.01 * L, 0)); tip.push(new THREE.Vector3(x - (f.lean ?? 0.35) * Math.abs(h), y + h, 0));
    }
    return plate(sign > 0 ? [tip, base] : [base, tip], S, part, fin, tailW(S));
  };
  if (S.dorsal) geos.push(ridge(S.dorsal, 'dorsal', 1, S.dorsal.soft ? 2 : 0));
  if (S.dorsal2) geos.push(ridge(S.dorsal2, 'dorsal', 1, S.dorsal2.soft ? 2 : 0));
  if (S.anal) geos.push(ridge(S.anal, 'anal', -1, S.anal.soft ? 2 : 0));
  // caudal
  { const c = S.caudal || { len: 0.22, hb: 0.2, hc: 0.42, fork: 0.5 }, N = 8, base = [], trail = [];
    const xt = xOf(0), cl = c.len * L;
    for (let i = 0; i <= N; i++) { const s = i / N * 2 - 1; const tr = c.fork >= 0 ? 1 - c.fork * (1 - Math.abs(s)) : Math.sqrt(1 - s * s * 0.9); base.push(new THREE.Vector3(xt + 0.02 * L, s * c.hb * L * 0.5 + yOff(0) * H, 0)); trail.push(new THREE.Vector3(xt - cl * tr, s * c.hc * L * 0.5 + yOff(0) * H, 0)); }
    geos.push(plate([trail, base], S, 'caudal', 0, () => 1)); }
  // pectorals: fans from a root on each flank
  { const pc = S.pectoral || { t: 0.62, len: 0.16, y: -0.05, rays: 5, a0: -0.2, a1: 1.1 };
    for (const sgn of [-1, 1]) {
      const t = pc.t, root = new THREE.Vector3(xOf(t), yOff(t) * H + pc.y * H, sgn * sideR(t) * 0.9), N = pc.rays, base = [], tip = [];
      for (let i = 0; i <= N; i++) { const a = lerp(pc.a0, pc.a1, i / N); base.push(root.clone()); tip.push(new THREE.Vector3(root.x - Math.cos(a) * pc.len * L, root.y - Math.sin(a) * 0.35 * pc.len * L * (pc.droop ?? 1), root.z + sgn * Math.sin(a) * pc.len * L)); }
      geos.push(plate(sgn > 0 ? [base, tip] : [tip, base], S, 'pectoral', 1, () => 0.05));
    } }
  // pelvic
  if (S.pelvic !== false) { const t = 0.6, root = new THREE.Vector3(xOf(t), yBot(t), 0), N = 2, base = [], tip = []; for (let i = 0; i <= N; i++) { const a = i / N; base.push(root.clone()); tip.push(new THREE.Vector3(root.x - 0.1 * L * (0.4 + a), root.y - 0.1 * L * (1 - a * 0.7), 0)); } geos.push(plate([base, tip], S, 'anal', 0, () => 0.2)); }
  // eyes
  for (const sgn of [-1, 1]) { const t = S.eyeT ?? 0.86, e = new THREE.SphereGeometry(S.eye ?? 0.035 * L, 8, 6); e.translate(xOf(t), yOff(t) * H + (S.eyeY ?? 0.12) * H, sgn * sideR(t) * 0.92); const n = e.attributes.position.count; const col = new Float32Array(n * 3), sw = new Float32Array(n).fill(0.05), af = new Float32Array(n); for (let i = 0; i < n; i++) { col[i * 3] = 0.03; col[i * 3 + 1] = 0.03; col[i * 3 + 2] = 0.04; } e.setAttribute('color', new THREE.BufferAttribute(col, 3)); e.setAttribute('sw', new THREE.BufferAttribute(sw, 1)); e.setAttribute('aFin', new THREE.BufferAttribute(af, 1)); e.deleteAttribute('uv'); geos.push(e.toNonIndexed()); }
  const g = mergeGeometries(geos, false); g.computeBoundingSphere(); return g;
}

// ---------------------------------------------------------------- swim shader
// instance attributes: aPhase, aAmp, aSpd. uAxis 0: lateral sway (fish), 1: vertical (rays, dolphins).
export function swimMaterial(S) {
  const u = { uLen: { value: S.len }, uBeat: { value: S.beat ?? 7 }, uAmp: { value: S.amp ?? 0.06 }, uAxis: { value: S.axis ?? 0 }, uWaveK: { value: S.waveK ?? 5 }, uWaveX: { value: S.waveX ?? 0 }, uPec: { value: S.pec ?? 0.2 }, uFinWave: { value: S.finWave ?? 0 }, uDull: { value: 0 } };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: S.rough ?? 0.5, metalness: 0.08, side: THREE.DoubleSide });
  oceanify(m, { caustic: 0.7, absorb: 0.15, key: 'swim', patch: (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float sw; attribute float aFin; attribute float aPhase; attribute float aAmp; attribute float aSpd; uniform float uTime, uLen, uBeat, uAmp, uAxis, uWaveK, uWaveX, uPec, uFinWave;')
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
{ float t = uTime * uBeat * aSpd + aPhase;
  float wave = sin(t - sw * uWaveK - position.x * uWaveX / uLen) * uAmp * aAmp * uLen * sw;
  if (uAxis < 0.5) transformed.z += wave; else transformed.y += wave;
  if (aFin > 0.5 && aFin < 1.5) { float f = sin(t * 0.7 + 1.3); float d = abs(position.z); transformed.x += f * uPec * d; transformed.y += f * uPec * 0.4 * d; }
  if (aFin > 1.5) transformed.z += sin(t * 1.6 + position.x * 30.0 / uLen) * 0.03 * uLen * uFinWave; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uDull;').replace('#include <map_fragment>', '#include <map_fragment>\n{ float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(l) * 0.7, uDull); }');
  } });
  m.userData.u = u; return m;
}

// ---------------------------------------------------------------- species
const C = (h) => new THREE.Color(h);
const band = (x, c, w) => Math.abs(x - c) < w;
export const SPECIES = {
  clownfish: { len: 0.12, h: 0.42, w: 0.16, beat: 9, amp: 0.08, n: 2, behaviour: 'anemone', speed: 0.35, flee: 0,
    dorsal: { t0: 0.3, t1: 0.75, h: () => 0.14, lean: 0.3 }, anal: { t0: 0.2, t1: 0.42, h: () => 0.1 }, caudal: { len: 0.2, hb: 0.3, hc: 0.5, fork: -1 }, pectoral: { t: 0.6, len: 0.2, y: -0.05, rays: 4, a0: -0.1, a1: 1.0 },
    color: (x, y, z, part) => { if (part === 'caudal' || part === 'pectoral' || part === 'anal') return _c.set('#f2b23a'); if (band(x, 0.2, 0.045) || band(x, -0.14, 0.045)) return _c.set('#f4f0e6'); if (x > 0.3 || y < -0.25) return _c.set('#f08a2a'); if (part === 'dorsal') return _c.set('#e9a84a'); return _c.set('#2a1f1a'); } },
  parrotfish: { len: 0.55, h: 0.36, w: 0.17, beat: 2.2, amp: 0.012, pec: 0.5, n: 4, behaviour: 'graze', speed: 0.5, flee: 2.5, topK: 1.1, round: 0.55, taper: 0.8, eyeT: 0.82, eyeY: 0.2, night: 'cocoon',
    dorsal: { t0: 0.18, t1: 0.82, h: () => 0.1, lean: 0.2 }, anal: { t0: 0.15, t1: 0.5, h: () => 0.08 }, caudal: { len: 0.2, hb: 0.3, hc: 0.5, fork: 0.15 }, pectoral: { t: 0.66, len: 0.22, y: 0, rays: 5, a0: -0.3, a1: 1.2, droop: 0.4 },
    color: (x, y, z, part) => { if (part === 'caudal' || part === 'dorsal' || part === 'anal') return _c.set('#3fb8b0').lerp(C('#f0a06a'), 0.5 + 0.5 * Math.sin(y * 20)); if (part === 'pectoral') return _c.set('#5cc0c8'); const bar = Math.abs(Math.sin((x + 0.5) * Math.PI * 5.5)) > 0.85 && y > -0.2 ? 1 : 0; if (x > 0.42) return _c.set('#4fb3c4'); _c.set('#e9a070').lerp(C('#7fc7c4'), bar * 0.75); if (y < -0.28) _c.lerp(C('#f3d6b0'), 0.6); return _c; } },
  butterflyfish: { len: 0.2, h: 0.62, w: 0.12, beat: 6, amp: 0.05, n: 2, behaviour: 'pair', speed: 0.3, flee: 2, night: 'hide', round: 0.5, taper: 0.9, eyeT: 0.84, eyeY: 0.18,
    dorsal: { t0: 0.25, t1: 0.8, h: (s) => 0.12 + 0.1 * Math.sin(s * Math.PI), lean: 0.5 }, anal: { t0: 0.22, t1: 0.5, h: () => 0.12 }, caudal: { len: 0.18, hb: 0.3, hc: 0.5, fork: -1 }, pelvic: true,
    color: (x, y, z, part) => { if (part === 'caudal') return _c.set('#f5c21a'); if (band(x, 0.36, 0.035) && part === 'body') return _c.set('#141414'); if (part === 'dorsal' && x < -0.05 && y > 0.4) return _c.set('#101010'); if (x < -0.08 || part === 'dorsal' || part === 'anal') return _c.set('#f2c026'); const d1 = Math.abs(((x - y) * 11) % 1 - 0.5) < 0.1 && x < 0.3 && y > -0.1, d2 = Math.abs(((x + y) * 11) % 1 - 0.5) < 0.1 && y < -0.05 && x < 0.3; return _c.set(d1 || d2 ? '#6a6a6a' : '#f4f3ee'); } },
  moorishIdol: { len: 0.2, h: 0.72, w: 0.1, beat: 5, amp: 0.04, n: 3, behaviour: 'pair', speed: 0.3, flee: 2, night: 'hide', round: 0.45, taper: 1.05, ped: 0.14, eyeT: 0.8, eyeY: 0.22, pelvic: true,
    dorsal: { t0: 0.3, t1: 0.78, h: (s) => 0.2 + 0.55 * Math.pow(Math.max(0, 1 - Math.abs(s - 0.82) * 3), 2), lean: 1.2 }, anal: { t0: 0.2, t1: 0.52, h: () => 0.16 }, caudal: { len: 0.18, hb: 0.3, hc: 0.5, fork: 0.3 },
    color: (x, y, z, part) => { if (part === 'caudal') return _c.set('#111111'); if (part === 'dorsal' && y > 0.55) return _c.set('#f5f3ea'); if (x > 0.36) return _c.set(y > 0.05 ? '#f0b53c' : '#111111'); if (x > 0.08) return _c.set(y > 0.32 ? '#f0b53c' : '#f5f3ea'); if (x > -0.26) return _c.set('#111111'); if (x > -0.4) return _c.set('#f5f3ea'); return _c.set('#111111'); } },
  emperorAngelfish: { len: 0.35, h: 0.6, w: 0.14, beat: 4.5, amp: 0.035, n: 1, behaviour: 'wander', speed: 0.3, flee: 2.2, night: 'hide', round: 0.5, taper: 0.9, eyeT: 0.84, eyeY: 0.15, pelvic: true,
    dorsal: { t0: 0.2, t1: 0.82, h: (s) => 0.1 + 0.08 * Math.sin(s * Math.PI), lean: 0.6, soft: true }, anal: { t0: 0.15, t1: 0.5, h: () => 0.14, soft: true }, caudal: { len: 0.18, hb: 0.3, hc: 0.5, fork: -1 },
    color: (x, y, z, part) => { if (part === 'caudal') return _c.set('#f1c232'); if (x > 0.3) { if (band(x, 0.36, 0.08) && y > -0.2) return _c.set('#1d2d6a'); return _c.set('#e8e3c8'); } const s = Math.abs(((x * 0.7 + y * 0.9) * 10) % 1) < 0.42; return _c.set(s ? '#f3c21e' : '#2a44a8'); } },
  juvenileEmperor: { len: 0.1, h: 0.62, w: 0.14, beat: 7, amp: 0.05, n: 1, behaviour: 'hover', speed: 0.15, flee: 1.2, round: 0.5, taper: 0.9, eyeT: 0.84, eyeY: 0.15, pelvic: true, label: 'emperorAngelfish',
    dorsal: { t0: 0.2, t1: 0.82, h: () => 0.14, lean: 0.5 }, anal: { t0: 0.15, t1: 0.5, h: () => 0.12 }, caudal: { len: 0.18, hb: 0.3, hc: 0.5, fork: -1 },
    color: (x, y) => { const d = Math.hypot((x + 0.25) * 1.3, y * 0.85); const ring = Math.abs((d * 9) % 1 - 0.5) < 0.18; return _c.set(ring ? '#f3f4f8' : '#101c5a'); } },
  powderBlueTang: { len: 0.22, h: 0.46, w: 0.13, beat: 6.5, amp: 0.05, n: 26, behaviour: 'school', speed: 0.9, flee: 2.5, round: 0.6, taper: 0.9, eyeT: 0.84, eyeY: 0.16, night: 'hide',
    dorsal: { t0: 0.2, t1: 0.84, h: () => 0.13, lean: 0.4 }, anal: { t0: 0.18, t1: 0.55, h: () => 0.12 }, caudal: { len: 0.2, hb: 0.3, hc: 0.5, fork: 0.25 }, pectoral: { t: 0.64, len: 0.2, y: 0, rays: 4, a0: -0.2, a1: 1.1 },
    color: (x, y, z, part) => { if (part === 'dorsal') return _c.set('#f6cf2a'); if (part === 'anal') return _c.set('#f4f3ee'); if (part === 'caudal') return _c.set(Math.abs(y) > 0.4 || x < -0.66 ? '#111111' : '#f4f3ee'); if (part === 'pectoral') return _c.set('#f6cf2a'); if (x > 0.26) return _c.set(y < -0.22 ? '#f4f3ee' : '#141414'); if (band(x, -0.44, 0.03)) return _c.set('#f6cf2a'); return _c.set('#4f9fe0'); } },
  picassoTriggerfish: { len: 0.25, h: 0.5, w: 0.15, beat: 1.5, amp: 0.006, finWave: 1, n: 1, behaviour: 'wander', speed: 0.3, flee: 1.8, night: 'hide', round: 0.45, taper: 1.0, eyeT: 0.78, eyeY: 0.3, pectoral: { t: 0.6, len: 0.14, y: 0.05, rays: 4, a0: -0.2, a1: 1.0 },
    dorsal: { t0: 0.18, t1: 0.52, h: () => 0.14, lean: 0.3, soft: true }, dorsal2: { t0: 0.6, t1: 0.68, h: () => 0.16, lean: 0.6 }, anal: { t0: 0.18, t1: 0.5, h: () => 0.14, soft: true }, caudal: { len: 0.16, hb: 0.3, hc: 0.5, fork: 0.1 },
    color: (x, y, z, part) => { if (part === 'caudal') return _c.set('#e3ded0'); if (part === 'dorsal' || part === 'anal') return _c.set('#f1efe6'); if (part === 'pectoral') return _c.set('#e8e2cc'); if (x < -0.28 && Math.abs(((x + 0.5) * 24) % 1 - 0.5) < 0.22 && y > -0.3) return _c.set('#111111'); if (Math.abs((x - 0.3) + (y - 0.08) * 0.8) < 0.045 && y > -0.3 && x > -0.1) return _c.set('#2a5fd0'); if (Math.abs((x - 0.2) + (y + 0.14) * 0.8) < 0.022 && x > -0.1 && y < 0.1) return _c.set('#f2c21e'); if (Math.abs((x + 0.02) - (y + 0.08) * 1.1) < 0.075 && y < 0.2 && x > -0.4 && x < 0.3) return _c.set('#101010'); if (y < -0.3) return _c.set('#151515'); if (y > 0.22 && x > -0.05) return _c.set('#8d8848'); return _c.set('#ddd3b0'); } },
  cleanerWrasse: { len: 0.1, h: 0.2, w: 0.1, beat: 8, amp: 0.07, n: 2, behaviour: 'station', speed: 0.25, flee: 0, night: 'hide', round: 0.7, taper: 0.9, eyeT: 0.86, eyeY: 0.1, pelvic: false,
    dorsal: { t0: 0.2, t1: 0.85, h: () => 0.06, lean: 0.3 }, anal: { t0: 0.2, t1: 0.55, h: () => 0.05 }, caudal: { len: 0.18, hb: 0.3, hc: 0.45, fork: 0.2 },
    color: (x, y, z, part) => { if (part !== 'body') return _c.set('#8ec6ff'); const w = 0.1 + 0.4 * (0.5 - x); if (Math.abs(y) < w) return _c.set('#121212'); return _c.set(x < -0.1 ? '#3f7fe8' : '#dfe9f2'); } },
  sergeantMajor: { len: 0.18, h: 0.5, w: 0.14, beat: 6, amp: 0.05, n: 18, behaviour: 'school', speed: 0.6, flee: 2, round: 0.55, taper: 0.9, eyeT: 0.84, eyeY: 0.15, night: 'hide',
    dorsal: { t0: 0.2, t1: 0.82, h: () => 0.12, lean: 0.4 }, anal: { t0: 0.18, t1: 0.5, h: () => 0.1 }, caudal: { len: 0.2, hb: 0.3, hc: 0.5, fork: 0.45 },
    color: (x, y, z, part) => { if (part !== 'body') return _c.set('#d9dfc8'); const bars = Math.abs(((x + 0.5) * 5.2) % 1 - 0.5) < 0.16 && x < 0.35 && y > -0.35; if (bars) return _c.set('#1b1b1b'); return _c.set(y > 0.15 ? '#e7cf3a' : '#e8ecec'); } },
  lionfish: { len: 0.32, h: 0.38, w: 0.16, beat: 2, amp: 0.012, n: 1, behaviour: 'hover', speed: 0.12, flee: 0.8, round: 0.5, taper: 0.85, eyeT: 0.82, eyeY: 0.2, night: 'active',
    dorsal: { t0: 0.25, t1: 0.86, h: (s) => 0.12 + 0.32 * Math.abs(Math.sin(s * Math.PI * 12)) * (0.5 + 0.5 * Math.sin(s * Math.PI)), lean: 0.5 }, anal: { t0: 0.2, t1: 0.5, h: () => 0.16 }, caudal: { len: 0.24, hb: 0.3, hc: 0.55, fork: -1 },
    pectoral: { t: 0.62, len: 0.6, y: 0.0, rays: 11, a0: -0.5, a1: 1.6, droop: 0.9 },
    color: (x, y, z, part) => { if (part === 'pectoral') { const a = Math.atan2(y, x); return _c.set(Math.abs((a * 9) % 1 - 0.5) < 0.25 ? '#8c2f2a' : '#f0e6d8'); } if (part === 'caudal' || part === 'dorsal' || part === 'anal') return _c.set(Math.abs((y * 12) % 1 - 0.5) < 0.25 ? '#8c2f2a' : '#f1e8dc'); const b = Math.abs(((x + 0.5) * 13) % 1 - 0.5) < 0.24; return _c.set(b ? '#8c2f2a' : '#f0dfcc'); } },
};

// ---------------------------------------------------------------- schools and behaviour
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _m = new THREE.Matrix4(), _t = new THREE.Vector3(), _d = new THREE.Vector3();
const _sd = new THREE.Vector3(), _sa = new THREE.Vector3(), ZERO = new THREE.Vector3();
// Fish turn; they do not flip. The nose swings toward where the animal wants to go, no faster than its body allows,
// and it swims along its nose, slowing through a hard turn. `want` is a desired velocity; o needs { f, v, sp }.
export function steer(o, want, dt, agility, accel = 3, maxPitch = 0.55) {
  const ws = want.length(); let c = 1;
  if (ws > 1e-3) {
    _sd.copy(want).multiplyScalar(1 / ws);
    if (Math.abs(_sd.y) > maxPitch) { const h = Math.hypot(_sd.x, _sd.z), k = Math.sqrt(1 - maxPitch * maxPitch) / Math.max(h, 1e-5); _sd.y = maxPitch * Math.sign(_sd.y); if (h < 1e-5) { _sd.x = o.f.x; _sd.z = o.f.z; } _sd.x *= k; _sd.z *= k; _sd.normalize(); }
    c = clamp(o.f.dot(_sd), -1, 1);
    if (c < -0.97) { // dead astern: begin the turn to one side rather than flipping through zero
      if (!o.side) o.side = Math.random() < 0.5 ? 1 : -1; _sa.set(-o.f.z, 0, o.f.x); if (_sa.lengthSq() < 1e-6) _sa.set(1, 0, 0); _sa.normalize(); _sd.addScaledVector(_sa, 0.6 * o.side).normalize(); c = clamp(o.f.dot(_sd), -1, 1);
    } else if (c > 0) o.side = 0;
    const ang = Math.acos(c);
    if (ang > 1e-4) {
      const step = Math.min(ang, agility * dt), t = step / ang, sn = Math.sin(ang), oy = o.f.x * _sd.z - o.f.z * _sd.x;
      if (sn > 1e-4) o.f.multiplyScalar(Math.sin((1 - t) * ang) / sn).addScaledVector(_sd, Math.sin(t * ang) / sn).normalize();
      o.turn = (oy > 0 ? 1 : -1) * step / Math.max(dt, 1e-4); // signed yaw rate, radians a second: drives the bank
    } else o.turn = 0;
  } else o.turn = (o.turn || 0) * Math.exp(-dt * 4);
  o.sp += (ws * (0.3 + 0.7 * Math.max(0, c)) - o.sp) * (1 - Math.exp(-dt * accel));
  o.v.copy(o.f).multiplyScalar(o.sp);
}
export class School {
  constructor(key, S, home, env, extra = {}) {
    this.key = key; this.S = S; this.home = home; this.env = env; this.extra = extra; this.n = extra.n ?? S.n;
    this.geo = fishGeometry(S); if (S.add) this.geo = S.add(this.geo, S); this.mat = swimMaterial(S); registerThumb(S.label || key, this.geo);
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, this.n); this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(home.x, home.y, home.z), 1e4); // kept tight around the school every frame, so a school behind you costs nothing this.mesh.castShadow = extra.shadow ?? S.len > 0.3;
    const ph = new Float32Array(this.n), am = new Float32Array(this.n), sp = new Float32Array(this.n);
    this.fish = [];
    for (let i = 0; i < this.n; i++) {
      ph[i] = rnd() * TAU; am[i] = rr(0.8, 1.2); sp[i] = rr(0.85, 1.15);
      const p = new THREE.Vector3(home.x + rr(-1, 1) * home.r * 0.6, home.y + rr(-1, 1) * home.ry, home.z + rr(-1, 1) * home.r * 0.6);
      { const v = new THREE.Vector3(rr(-1, 1), 0, rr(-1, 1)).normalize(); this.fish.push({ p, v: v.clone().multiplyScalar(S.speed * 0.5), f: v, sp: S.speed * 0.5, turn: 0, target: p.clone(), timer: rnd() * 3, pause: 0, bank: 0, s: rr(0.85, 1.15), hide: null, sleep: 0 }); }
    }
    this.geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(ph, 1)); this.geo.setAttribute('aAmp', new THREE.InstancedBufferAttribute(am, 1)); this.geo.setAttribute('aSpd', new THREE.InstancedBufferAttribute(sp, 1));
    this.pick = this.fish.map((f) => ({ key: S.label || key, p: f.p, r: Math.max(0.25, S.len * 0.7), fr: S.len * f.s * 0.62, fish: f, school: this }));
    this.night = 0;
    // how fast this body can swing its nose round (radians a second): a damselfish darts, a shark arcs
    this.agility = clamp(1.7 / Math.pow(S.len, 0.8), 0.35, 8) * (S.behaviour === 'anemone' || S.behaviour === 'station' ? 1.3 : 1);
  }
  newTarget(f) {
    const h = this.home, b = this.S.behaviour;
    if (b === 'anemone') { const a = rnd() * TAU, d = rr(0.25, 0.55); f.target.set(h.x + Math.cos(a) * d, h.y + rr(0.2, 0.55), h.z + Math.sin(a) * d); f.timer = rr(0.4, 1.4); return; }
    if (b === 'station') { f.target.set(h.x + rr(-0.25, 0.25), h.y + rr(-0.2, 0.3), h.z + rr(-0.25, 0.25)); f.timer = rr(0.5, 1.2); return; }
    if (b === 'vortex') { // a slow wheel of fish around a centre, each on its own ring and level
      f.ang = (f.ang ?? rnd() * TAU) + rr(0.45, 0.8); const d = h.r * (f.rad ?? (f.rad = rr(0.5, 1))); f.target.set(h.x + Math.cos(f.ang) * d, h.y + (f.lvl ?? (f.lvl = rr(-1, 1))) * h.ry, h.z + Math.sin(f.ang) * d); f.timer = 4; return; }
    if (b === 'cloud') { f.target.set(h.x + rr(-1, 1) * h.r, h.y + rr(0, 1) * h.ry, h.z + rr(-1, 1) * h.r); f.timer = rr(0.8, 2.5); this.clear(f.target); return; }
    if (b === 'hover') { f.target.set(h.x + rr(-0.4, 0.4) * h.r, h.y + rr(-0.3, 0.3) * h.ry, h.z + rr(-0.4, 0.4) * h.r); f.timer = rr(2, 5); this.clear(f.target); return; }
    const a = rnd() * TAU, d = Math.sqrt(rnd()) * h.r;
    f.target.set(h.x + Math.cos(a) * d, h.y + rr(-1, 1) * h.ry, h.z + Math.sin(a) * d);
    const fl = terrainY(f.target.x, f.target.z); if (f.target.y < fl + 0.6) f.target.y = fl + 0.6;
    f.timer = rr(2, 6); this.clear(f.target);
    if (b === 'graze' && rnd() < 0.5) f.pause = rr(1.5, 3);
  }
  // a place to swim to is never inside rock
  clear(t) { const m = this.S.len * 0.5 + 0.25; for (const e of this.env.rocks) rockPush(e, t, m); }
  update(dt, cam, night) {
    const S = this.S, fish = this.fish, b = S.behaviour, spd = S.speed, ag = this.agility;
    this.night += ((S.night === 'hide' || S.night === 'cocoon') && night ? 1 : 0 - this.night) * (1 - Math.exp(-dt * 0.5));
    if (this.mat.userData.u) this.mat.userData.u.uDull.value = (S.night === 'hide' || S.night === 'cocoon') ? this.night * 0.8 : 0;
    const act = S.night === 'active' ? (night ? 1.6 : 0.6) : 1;
    const dive = S.dive && Math.hypot(cam.position.x - this.home.x, cam.position.y - this.home.y, cam.position.z - this.home.z) < S.dive;
    for (let i = 0; i < fish.length; i++) {
      const f = fish[i]; let sp = spd * f.s * act;
      // hiding at night: go to a hide spot and stay still
      if ((S.night === 'hide' || S.night === 'cocoon') && night) {
        if (!f.hide) { const hs = this.env.hideSpots; f.hide = hs[(i * 7 + 3) % hs.length]; }
        _d.subVectors(f.hide, f.p); const dd = _d.length(); if (dd < 0.15) { steer(f, ZERO, dt, ag, 3); f.sleep = Math.min(1, f.sleep + dt * 0.5); this.place(i, f, dt); continue; }
        f.sleep = 0; _d.multiplyScalar(sp * Math.min(1.4, 0.3 + dd) / dd); steer(f, _d, dt, ag, 2); this.integrate(f, dt, cam); this.place(i, f, dt); continue;
      } else if (f.hide) { f.hide = null; f.sleep = 0; }
      if (dive) { if (!f.dove) { f.dove = 1; f.target.set(this.home.x + rr(-0.25, 0.25), this.home.y - 0.55, this.home.z + rr(-0.25, 0.25)); } f.timer = 0.4; sp *= 4; } else f.dove = 0;
      f.timer -= dt; if (f.timer <= 0) this.newTarget(f);
      if (f.spook > 0 && f.fleeV) { steer(f, f.fleeV, dt, ag * 3 + 3, 9, 0.8); this.integrate(f, dt, cam); this.place(i, f, dt); continue; }
      if (f.pause > 0) { f.pause -= dt; steer(f, ZERO, dt, ag, 4); this.integrate(f, dt, cam); this.place(i, f, dt); continue; }
      _d.subVectors(f.target, f.p); const dist = _d.length(); if (dist < Math.max(0.3, S.len * 1.2, sp / ag * 1.4) && !dive) f.timer = 0; if (dive && dist < 0.12) sp = 0; _d.multiplyScalar(1 / Math.max(dist, 0.01));
      _t.copy(_d).multiplyScalar(sp);
      if (b === 'school' || b === 'pair') { // cohesion + alignment + separation
        _u.set(0, 0, 0); _r.set(0, 0, 0); let c = 0;
        for (let j = 0; j < fish.length; j++) { if (j === i) continue; const g = fish[j]; const d2 = g.p.distanceToSquared(f.p); if (d2 < 9) { _u.add(g.v); _r.add(g.p); c++; if (d2 < (S.len * 1.6) ** 2) { _f.subVectors(f.p, g.p).multiplyScalar(0.9 / (d2 + 0.01)); _t.add(_f); } } }
        if (c) { _u.multiplyScalar(1 / c); _r.multiplyScalar(1 / c).sub(f.p); _t.addScaledVector(_u, 0.9).addScaledVector(_r, 0.5); if (b === 'pair' && i > 0) _t.addScaledVector(_r, 1.5); }
        if (b === 'school') { const tl = _t.length(); if (tl > 0) _t.multiplyScalar(sp / tl); }
      }
      // flee the swimmer
      if (S.flee > 0 && !dive && !cam.userData.holding) { /* not while you are holding one to look at: it would only ever show you its tail */ _f.subVectors(f.p, cam.position); const d = _f.length(); if (d < S.flee) { _f.multiplyScalar((S.flee - d) * 4 / d); _t.add(_f); } }
      // sand rising ahead (the wall, a sand bank): lift the nose early instead of running into it
      let climb = 0; if (b !== 'anemone' && b !== 'station' && !dive) { const la = Math.max(0.8, f.sp * 1.6 + S.len), need = terrainY(f.p.x + f.f.x * la, f.p.z + f.f.z * la) + 0.5 + S.len * 0.3 - (f.p.y + f.f.y * la); if (need > 0) { climb = Math.min(1, need / la); _t.y += need * (0.8 + sp) / la * 2.2; } }
      steer(f, _t, dt, dive ? ag * 2.5 + 2 : ag * (1 + climb), b === 'anemone' || b === 'station' || dive ? 6 : b === 'cloud' ? 3.5 : 2.2, dive ? 0.9 : 0.55 + 0.35 * climb);
      this.integrate(f, dt, cam); this.place(i, f, dt);
    }
    const bs = this.mesh.boundingSphere, bc = bs.center; let r2 = 0; bc.set(0, 0, 0);
    for (let i = 0; i < fish.length; i++) bc.add(fish[i].p); bc.multiplyScalar(1 / fish.length);
    for (let i = 0; i < fish.length; i++) { const d2 = bc.distanceToSquared(fish[i].p); if (d2 > r2) r2 = d2; }
    bs.radius = Math.sqrt(r2) + S.len * 2.2 + 0.2;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  // a poke in the water: fish near the line of the finger dart away from it (the giants take no notice)
  startle(o, dir, reach = 26) {
    const S = this.S; if (S.len > 1.2) return 0; let n = 0;
    for (const f of this.fish) { if (f.sleep > 0.2) continue; _d.subVectors(f.p, o); const t = _d.dot(dir); if (t < 0.3 || t > reach) continue; _d.addScaledVector(dir, -t); const d = _d.length(), R = 1.0 + 0.07 * t; if (d > R) continue;
      if (d < 1e-3) _d.set(0, 1, 0); else _d.multiplyScalar(1 / d); const kick = Math.max(1.4, S.speed * 2.4) * (1 - 0.5 * d / R);
      (f.fleeV || (f.fleeV = new THREE.Vector3())).copy(_d).multiplyScalar(kick).addScaledVector(dir, kick * 0.35); f.pause = 0; f.spook = 0.9; f.timer = Math.max(f.timer, 0.9); n++; }
    return n;
  }
  integrate(f, dt, cam) {
    const S = this.S; if (f.spook > 0) f.spook -= dt; const max = f.spook > 0 ? Math.max(2.4, S.speed * 4) : S.speed * (f.dove ? 6 : 2.6); if (f.sp > max) { f.sp = max; f.v.copy(f.f).multiplyScalar(max); }
    f.p.addScaledVector(f.v, dt);
    // the sand and the surface turn the nose, they do not bounce the fish
    const fl = terrainY(f.p.x, f.p.z) + (S.behaviour === 'anemone' ? 0.1 : 0.45); if (f.p.y < fl) { f.p.y += Math.min((fl - f.p.y) * Math.min(1, dt * 7), 0.03 + 1.5 * dt); if (f.f.y < 0.12) { f.f.y += dt * 2.5; f.f.normalize(); } }
    if (f.p.y > -0.6) { f.p.y = -0.6; if (f.f.y > -0.05) { f.f.y -= dt * 2.5; f.f.normalize(); } }
    if (S.behaviour !== 'anemone' && S.behaviour !== 'station' && !f.dove) { // rock: slide along it, and ease out of it rather than popping out
      const x0 = f.p.x, y0 = f.p.y, z0 = f.p.z; let hit = false; for (const e of this.env.rocks) if (rockPush(e, f.p, S.len * 0.5, f.v)) hit = true;
      if (hit) { const dx = f.p.x - x0, dy = f.p.y - y0, dz = f.p.z - z0, d = Math.hypot(dx, dy, dz), k = Math.min(1, dt * 6, (0.03 + 1.5 * dt) / Math.max(d, 1e-6)); f.p.set(x0 + dx * k, y0 + dy * k, z0 + dz * k);
        if (d > 1e-5) { _d.set(dx / d, dy / d, dz / d); f.f.addScaledVector(_d, Math.min(1, dt * 5)).normalize(); } } }
  }
  place(i, f, dt) {
    f.bank += (clamp(-(f.turn || 0) * 0.22, -0.6, 0.6) - f.bank) * (1 - Math.exp(-dt * 3));
    _f.copy(f.f); if (Math.abs(_f.y) > 0.95) _f.y = 0.95 * Math.sign(_f.y);
    _r.crossVectors(_f, UP).normalize(); _u.crossVectors(_r, _f).normalize();
    if (f.bank) { _u.applyAxisAngle(_f, f.bank); _r.applyAxisAngle(_f, f.bank); }
    let sc = f.s; if (f.puffT) { const k = clamp((f.puffT - performance.now()) / 1000, 0, 1) * clamp((performance.now() - f.puff0) / 350, 0, 1); sc *= 1 + 0.9 * k; if (performance.now() > f.puffT) f.puffT = 0; }
    _m.makeBasis(_f, _u, _r); _m.setPosition(f.p); _m.scale(_t.setScalar(sc)); this.mesh.setMatrixAt(i, _m);
  }
}

// ---------------------------------------------------------------- build all fish
export function buildFish(scene, env, isMobile) {
  srand(99);
  const schools = [], pick = [];
  const add = (key, home, extra) => { const s = new School(key, SPECIES[key], home, env, extra); scene.add(s.mesh); schools.push(s); pick.push(...s.pick); return s; };
  const g = env.garden; // centre of the coral garden
  for (const a of env.anemones) add('clownfish', { x: a.x, y: a.y, z: a.z, r: 0.4, ry: 0.2 }, { n: 2 });
  const parrots = add('parrotfish', { x: g.x, y: g.y, z: g.z, r: 26, ry: 2.5 }, { n: isMobile ? 4 : 8 });
  // mucus cocoons for sleeping parrotfish
  const cocoonMat = new THREE.MeshStandardMaterial({ color: '#cfe9f3', transparent: true, opacity: 0.22, roughness: 0.25, metalness: 0, depthWrite: false, side: THREE.DoubleSide });
  const cocoons = parrots.fish.map(() => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), cocoonMat); m.visible = false; scene.add(m); return m; });
  add('butterflyfish', { x: g.x - 8, y: g.y, z: g.z - 4, r: 10, ry: 2 }, { n: 2 });
  add('butterflyfish', { x: g.x + 9, y: g.y, z: g.z + 10, r: 10, ry: 2 }, { n: 2 });
  add('moorishIdol', { x: g.x + 4, y: g.y + 1, z: g.z - 12, r: 12, ry: 2 }, { n: 3 });
  add('emperorAngelfish', { x: env.station.x, y: env.station.y, z: env.station.z, r: 5, ry: 1.2 }, { n: 1 });
  add('juvenileEmperor', { x: env.juvenile.x, y: env.juvenile.y, z: env.juvenile.z, r: 0.5, ry: 0.3 }, { n: 1 });
  add('powderBlueTang', { x: g.x, y: g.y + 1.0, z: g.z + 14, r: 18, ry: 2.5 }, { n: isMobile ? 22 : 55 });
  add('powderBlueTang', { x: g.x + 14, y: g.y + 1.5, z: g.z - 24, r: 18, ry: 2.5 }, { n: isMobile ? 10 : 40 });
  for (const [bx, bz] of [[-14, -22], [16, -30], [-6, 8], [12, 14]]) add('butterflyfish', { x: bx, y: g.y + 0.5, z: bz, r: 8, ry: 2 }, { n: 2 });
  add('moorishIdol', { x: g.x - 10, y: g.y + 1, z: g.z + 16, r: 12, ry: 2 }, { n: isMobile ? 3 : 5 });
  add('emperorAngelfish', { x: g.x - 12, y: g.y, z: g.z - 14, r: 8, ry: 1.5 }, { n: 1 });
  add('picassoTriggerfish', { x: env.rubble.x - 6, y: env.rubble.y, z: env.rubble.z, r: 10, ry: 1.5 }, { n: 1 });
  add('cleanerWrasse', { x: env.station.x, y: env.station.y, z: env.station.z, r: 0.3, ry: 0.3 }, { n: 2 });
  add('sergeantMajor', { x: g.x, y: g.y + 3.5, z: g.z + 30, r: 11, ry: 2 }, { n: isMobile ? 18 : 45 });
  add('sergeantMajor', { x: g.x - 10, y: g.y + 3, z: g.z - 10, r: 14, ry: 2 }, { n: isMobile ? 10 : 40 });
  add('lionfish', { x: env.lion.x, y: env.lion.y, z: env.lion.z, r: 1.2, ry: 0.5 }, { n: 1 });
  return { schools, pick, update: (dt, cam, night) => { for (const s of schools) s.update(dt, cam, night); cocoons.forEach((m, i) => { const f = parrots.fish[i]; m.visible = f.sleep > 0.03; if (m.visible) { m.position.copy(f.p); m.scale.set(0.45 * f.sleep, 0.3 * f.sleep, 0.3 * f.sleep); m.quaternion.setFromRotationMatrix(parrots.mesh.matrixWorld); } }); } };
}
