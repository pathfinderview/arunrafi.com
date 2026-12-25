// Beyond the garden: the wall, the deep sand, the shipwreck and its residents, and visitors from the blue.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as C from './corals.js';
import { School, SPECIES } from './fish.js';
import { coralMat } from './reef.js';
import { oceanify } from './ocean.js';
import { terrainY, makeRock } from './terrain.js';
import { srand, rnd, rr, noise3, clamp } from './noise.js';
import { registerThumb } from './thumbs.js';

const TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0), _c = new THREE.Color(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
const stripe = (v, n, w) => Math.abs((((v + 0.5) * n) % 1 + 1) % 1 - 0.5) < w;
const spot = (x, y, k, th) => Math.sin(x * k * 6.283) * Math.sin(y * k * 3.9) > th;
const fin = (p) => p !== 'body';
const SHARK = { round: 0.75, taper: 1.0, ped: 0.06, pelvic: false, botK: 0.85, eyeT: 0.9, eyeY: 0.05,
  dorsal: { t0: 0.5, t1: 0.63, h: (s) => 0.13 * Math.sin(Math.min(1, s * 1.5) * 1.57), lean: 0.9 }, dorsal2: { t0: 0.2, t1: 0.25, h: () => 0.03, lean: 0.8 }, anal: { t0: 0.2, t1: 0.25, h: () => 0.03, lean: 0.8 },
  caudal: { len: 0.24, hb: 0.05, hc: 0.5, fork: 0.7 }, pectoral: { t: 0.7, len: 0.2, y: -0.25, rays: 4, a0: 0.2, a1: 1.0, droop: 1.3 } };

Object.assign(SPECIES, {
  glassfish: { len: 0.07, h: 0.42, w: 0.14, nx: 10, nr: 6, beat: 9, amp: 0.07, n: 120, behaviour: 'cloud', speed: 0.25, flee: 0, round: 0.6, pelvic: false, rough: 0.25,
    dorsal: { t0: 0.3, t1: 0.7, h: () => 0.1, lean: 0.4 }, anal: { t0: 0.2, t1: 0.5, h: () => 0.1 }, caudal: { len: 0.24, hb: 0.3, hc: 0.5, fork: 0.5 },
    color: (x, y, z, p) => fin(p) ? _c.set('#f6dfae') : _c.set(y < -0.1 ? '#f7e9d2' : x > 0.25 ? '#f0a8a0' : '#e7bb62') },
  batfish: { len: 0.42, h: 0.95, w: 0.1, nx: 26, beat: 3, amp: 0.03, n: 5, behaviour: 'hover', speed: 0.2, flee: 0, round: 0.4, taper: 1.0, ped: 0.16, eyeT: 0.82, eyeY: 0.12, eye: 0.014,
    dorsal: { t0: 0.25, t1: 0.75, h: (s) => 0.2 + 0.32 * Math.sin(s * 3.14), lean: 0.5 }, anal: { t0: 0.22, t1: 0.6, h: (s) => 0.2 + 0.3 * Math.sin(s * 3.14), lean: 0.5 }, caudal: { len: 0.18, hb: 0.3, hc: 0.5, fork: 0.05 },
    color: (x, y, z, p) => { if (p === 'caudal') return _c.set('#d9d28a'); if (Math.abs(x - 0.36) < 0.05 || Math.abs(x - 0.14) < 0.06) return _c.set('#2c2a26'); if (fin(p)) return _c.set(Math.abs(y) > 0.75 ? '#2c2a26' : '#cfc9a0'); return _c.set('#cfd3cf'); } },
  giantGrouper: { len: 2.0, h: 0.38, w: 0.27, nx: 50, beat: 1.2, amp: 0.02, pec: 0.3, n: 1, behaviour: 'hover', speed: 0.12, flee: 0, round: 0.55, taper: 0.92, eyeT: 0.84, eyeY: 0.2, eye: 0.02,
    dorsal: { t0: 0.2, t1: 0.8, h: (s) => 0.07 + 0.03 * Math.abs(Math.sin(s * 30)), lean: 0.3 }, anal: { t0: 0.18, t1: 0.42, h: () => 0.08 }, caudal: { len: 0.16, hb: 0.3, hc: 0.5, fork: -1 }, pectoral: { t: 0.64, len: 0.16, y: -0.05, rays: 5, a0: -0.2, a1: 1.2 },
    color: (x, y, z, p) => { if (fin(p)) return _c.set(spot(x, y, 8, 0.5) ? '#2a2a20' : '#c9b548'); const m = noise3(x * 9, y * 6, z * 3); return _c.set(m > 0.62 ? '#8f8a66' : m > 0.42 ? '#5d5d44' : '#3f4234'); } },
  greyReefShark: Object.assign({ len: 1.7, h: 0.17, w: 0.15, nx: 44, beat: 3, amp: 0.05, waveK: 4, n: 5, behaviour: 'wander', speed: 1.1, flee: 0, eye: 0.012,
    color: (x, y, z, p) => { if (p === 'caudal') return _c.set(x < -0.64 ? '#16181a' : '#7a858b'); if (fin(p)) return _c.set('#77828a'); return _c.set(y < -0.12 ? '#edf0ee' : '#7f8a90'); } }, SHARK),
  tigerShark: Object.assign({ len: 3.6, h: 0.18, w: 0.17, nx: 60, beat: 1.6, amp: 0.05, waveK: 4, n: 1, behaviour: 'wander', speed: 0.9, flee: 0, eye: 0.01,
    color: (x, y, z, p) => { if (fin(p)) return _c.set('#6c7a80'); if (y < -0.14) return _c.set('#eef0ea'); return _c.set(stripe(x + y * 0.08, 20, 0.16) && y > -0.02 && x < 0.3 ? '#3f4b50' : '#77858a'); } }, SHARK, { round: 0.6 }),
  tuna: { len: 1.2, h: 0.28, w: 0.2, nx: 34, nr: 10, beat: 9, amp: 0.035, n: 9, behaviour: 'school', speed: 3.2, flee: 0, round: 0.75, taper: 1.0, ped: 0.04, pelvic: false, eye: 0.02,
    dorsal: { t0: 0.24, t1: 0.42, h: (s) => 0.2 * Math.pow(s, 1.5), lean: 1.4 }, dorsal2: { t0: 0.5, t1: 0.62, h: () => 0.07, lean: 0.6 }, anal: { t0: 0.24, t1: 0.42, h: (s) => 0.2 * Math.pow(s, 1.5), lean: 1.4 }, caudal: { len: 0.2, hb: 0.03, hc: 0.5, fork: 0.92 }, pectoral: { t: 0.66, len: 0.22, y: -0.1, rays: 4, a0: 0.1, a1: 0.7, droop: 1.4 },
    color: (x, y, z, p) => { if (fin(p)) return _c.set('#f2c81e'); if (y > 0.12) return _c.set('#1f3350'); if (Math.abs(y - 0.07) < 0.045) return _c.set('#e3c33a'); return _c.set('#cfd6da'); } },
  sardine: { len: 0.15, h: 0.2, w: 0.11, nx: 9, nr: 6, beat: 11, amp: 0.07, n: 240, behaviour: 'cloud', speed: 0.9, flee: 0, round: 0.8, pelvic: false, rough: 0.25,
    dorsal: { t0: 0.4, t1: 0.6, h: () => 0.05, lean: 0.4 }, anal: { t0: 0.2, t1: 0.35, h: () => 0.03 }, caudal: { len: 0.2, hb: 0.2, hc: 0.45, fork: 0.7 },
    color: (x, y, z, p) => _c.set(y > 0.15 ? '#3f6f95' : '#dfe8ee') },
  redtoothTrigger: { len: 0.28, h: 0.5, w: 0.14, nx: 18, nr: 8, beat: 2, amp: 0.008, finWave: 1, n: 45, behaviour: 'cloud', dive: 3.4, speed: 0.4, flee: 0, round: 0.45, taper: 1.0, eyeT: 0.76, eyeY: 0.3, pelvic: false,
    dorsal: { t0: 0.16, t1: 0.52, h: () => 0.15, lean: 0.3, soft: true }, anal: { t0: 0.16, t1: 0.5, h: () => 0.15, lean: 0.3, soft: true }, caudal: { len: 0.34, hb: 0.25, hc: 0.75, fork: 0.85 },
    color: (x, y, z, p) => { if (fin(p)) return _c.set('#2f8fd6'); if (x > 0.3) return _c.set('#4f9bd0'); return _c.set('#2a3a98'); } },
  regalAngelfish: { len: 0.22, h: 0.58, w: 0.13, beat: 5, amp: 0.04, n: 2, behaviour: 'pair', speed: 0.3, flee: 1.8, round: 0.5, taper: 0.92, eyeT: 0.84, eyeY: 0.15, night: 'hide',
    dorsal: { t0: 0.2, t1: 0.82, h: () => 0.13, lean: 0.6, soft: true }, anal: { t0: 0.15, t1: 0.5, h: () => 0.14, soft: true }, caudal: { len: 0.18, hb: 0.3, hc: 0.5, fork: -1 },
    color: (x, y, z, p) => { if (p === 'caudal') return _c.set('#f4c81e'); if (p === 'dorsal') return _c.set('#2f4fb8'); if (p === 'anal') return _c.set('#f0a51e'); if (x > 0.32) return _c.set('#f0b02a'); const k = (((x + y * 0.12 + 0.5) * 8.5) % 1 + 1) % 1; return _c.set(k < 0.3 ? '#f4f6fb' : k < 0.4 || k > 0.92 ? '#1d2c66' : '#f29a1c'); } },
  clownTriggerfish: { len: 0.4, h: 0.5, w: 0.16, beat: 1.5, amp: 0.006, finWave: 1, n: 1, behaviour: 'wander', speed: 0.3, flee: 1.5, round: 0.45, taper: 1.0, eyeT: 0.74, eyeY: 0.28,
    dorsal: { t0: 0.18, t1: 0.5, h: () => 0.13, lean: 0.3, soft: true }, anal: { t0: 0.18, t1: 0.48, h: () => 0.13, soft: true }, caudal: { len: 0.17, hb: 0.3, hc: 0.5, fork: -1 },
    color: (x, y, z, p) => { if (p === 'caudal') return _c.set(Math.abs(x + 0.6) < 0.035 ? '#f7f3e0' : '#141414'); if (fin(p)) return _c.set('#e9e4cf'); if (x > 0.41) return _c.set('#f6a81e'); if (y < -0.02 && Math.hypot((((x + 0.5) * 5.5) % 1) - 0.5, (((y + 0.5) * 5.5) % 1) - 0.5) < 0.36) return _c.set('#f7f5ea'); if (y > 0.22 && x < 0.15 && spot(x, y, 9, 0.2)) return _c.set('#e9c63a'); return _c.set('#141414'); } },
});

const inst = (scene, geo, mat, items, shadow) => { const im = new THREE.InstancedMesh(geo, mat, items.length); items.forEach((it, i) => { _m.compose(it.p, it.q, _s.setScalar(it.s)); im.setMatrixAt(i, _m); if (it.c) im.setColorAt(i, it.c); }); im.castShadow = !!shadow; im.receiveShadow = true; scene.add(im); return im; };
const qUp = (n, blend) => new THREE.Quaternion().setFromUnitVectors(UP, n.clone().lerp(UP, blend).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(UP, rnd() * TAU));
function tint(g, hex) { if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); const n = g.attributes.position.count, c = new Float32Array(n * 3); const fn = typeof hex === 'function' ? hex : null, k = new THREE.Color(fn ? '#fff' : hex), p = g.attributes.position; for (let i = 0; i < n; i++) { if (fn) k.set(fn(p.getX(i), p.getY(i), p.getZ(i))); c[i * 3] = k.r; c[i * 3 + 1] = k.g; c[i * 3 + 2] = k.b; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; }

export function buildDeep(scene, env, rocks, more, isMobile) {
  srand(31337);
  const pick = [], schools = [], M = isMobile ? 0.45 : 1, N = (n) => Math.max(1, Math.round(n * M));
  const add = (key, p, r, extra) => pick.push(Object.assign({ key, p, r }, extra));
  const sch = (key, home, n) => { const s = new School(key, SPECIES[key], home, env, { n }); scene.add(s.mesh); schools.push(s); pick.push(...s.pick); return s; };
  const HUES = [0.95, 0.88, 0.8, 0.72, 0.6, 0.5, 0.16, 0.08, 0.02, 0.0];
  const vivid = (k = 1.5, sat = 0.85, lit = 0.56) => new THREE.Color().setHSL(HUES[(rnd() * HUES.length) | 0], sat * rr(0.85, 1), lit * rr(0.9, 1.1)).multiplyScalar(k);

  // ---- the wall: two staggered rows of big rock down the slope, dressed with fans, sponges and soft coral
  const wall = [];
  for (let x = -84; x <= 84; x += 12) { for (const [z, sx, sy, sz] of [[50.5, 7, 4.6, 5], [57, 8, 6.6, 5.5]]) { const m = makeRock(300 + wall.length, x + rr(-2, 2) + (z > 55 ? 6 : 0), z + rr(-1, 1), sx * rr(0.85, 1.15), sy * rr(0.85, 1.15), sz); scene.add(m); m.updateMatrixWorld(true); wall.push(m); rocks.push(m); env.rocks.push(m.userData.ell); } }
  const mat = coralMat({ absorb: 0.12 }), sway = coralMat({ absorb: 0.12, sway: 0.05 }), fanM = coralMat({ absorb: 0.12, sway: 0.05, side: THREE.DoubleSide });
  const dress = (key, geos, m, spots, s0, s1, up, r, tintK, shadow) => { const per = geos.map(() => []); spots.forEach((sp, i) => { const s = rr(s0, s1); per[i % geos.length].push({ p: sp.p, q: qUp(sp.n, up), s, c: tintK ? vivid(tintK) : null }); add(key, sp.p, r * s, { base: true }); }); per.forEach((it, i) => it.length && inst(scene, geos[i], m, it, shadow)); };
  dress('seaFan', [C.seaFan(11, 0.0), C.seaFan(12, 0.82), C.seaFan(13, 0.06), C.seaFan(14, 0.93), C.seaFan(15, 0.13)], fanM, env.rockSpots(wall, N(110), -0.4, 0.55, 1.5), 1.6, 3.4, 1.0, 0.8, 0, false);
  dress('leatherCoral', [C.leatherCoral(11), C.leatherCoral(12)], sway, env.rockSpots(wall, N(70), 0.4, 1, 1.4), 0.8, 1.8, 0.7, 0.65, 1.3, false);
  dress('barrelSponge', [C.barrelSponge(11), C.barrelSponge(12)], mat, env.rockSpots(wall, N(26), 0.55, 1, 2.2), 0.8, 1.7, 0.8, 0.75, 2.2, true);
  dress('tableCoral', [C.tableCoral(11), C.tableCoral(12)], mat, env.rockSpots(wall, N(30), 0.7, 1, 2.6), 0.7, 1.6, 0.85, 1.0, 1.35, true);
  { const keep = pick.length; dress('brainCoral', [C.brainCoral(11, 14, true), C.brainCoral(12, 14, true)], mat, env.rockSpots(wall, N(900), 0.0, 1, 0.3), 0.12, 0.4, 0.25, 1.0, 1.5, false); pick.length = keep; } // the small encrusting knobs are scenery, not targets

  // ---- the wreck: an old cargo boat lying on the deep sand
  const W = new THREE.Group(), Lh = 10.5, B = 2.5, D = 3.0, nt = 44, na = 14, pos = [], col = [], idx = [];
  const rust = new THREE.Color('#7b4a2e'), dark = new THREE.Color('#3a2a22'), algae = new THREE.Color('#3f6f62'), pinkc = new THREE.Color('#b0708a');
  for (let i = 0; i <= nt; i++) { const t = i / nt * 2 - 1, b = B * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), t < 0 ? 6 : 3)), 0.5) + 0.06;
    for (let j = 0; j <= na; j++) { const a = j / na * Math.PI, x = Math.cos(a) * b, y = D * (1 - Math.pow(Math.sin(a), 0.6)) + 0.25 * t * t;
      pos.push(x, y, t * Lh); const n1 = noise3(x * 0.9 + 3, y * 0.9, t * Lh * 0.5), n2 = noise3(x * 2.2, y * 2.2 + 9, t * Lh * 1.2); _c.copy(dark).lerp(rust, n1 * 1.3); if (n2 > 0.6) _c.lerp(algae, 0.7); if (n2 < 0.28) _c.lerp(pinkc, 0.5); col.push(_c.r, _c.g, _c.b); } }
  for (let i = 0; i < nt; i++) for (let j = 0; j < na; j++) { if (noise3(i * 0.33, j * 0.5, 4.2) > 0.74 && Math.abs(j - na / 2) > 2) continue; const a = i * (na + 1) + j, b2 = a + 1, d = a + na + 1, e = d + 1; idx.push(a, d, b2, b2, d, e); }
  let hull = new THREE.BufferGeometry(); hull.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hull.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); hull.setIndex(idx); hull.computeVertexNormals(); hull = hull.toNonIndexed();
  const parts = [hull], rustFn = (x, y, z) => (noise3(x * 1.5, y * 1.5, z * 1.5) > 0.55 ? '#3f6f62' : noise3(x * 3, y * 3, z * 3) > 0.5 ? '#7b4a2e' : '#4a3328');
  const box = (w, h, d, x, y, z, ry = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateZ(rz); g.rotateY(ry); g.translate(x, y, z); parts.push(tint(g, rustFn)); };
  for (let z = -Lh + 1.2; z < Lh - 2.2; z += 0.62) { if (rnd() < 0.5 || (z > -3 && z < 4)) continue; const t = z / Lh, b = B * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), t < 0 ? 6 : 3)), 0.5); box(b * 1.9, 0.08, 0.5, 0, D + 0.25 * t * t - 0.12, z); }
  for (const [px, pz] of [[-1.3, -8], [1.3, -8], [-1.3, -5.6], [1.3, -5.6]]) box(0.16, 2.3, 0.16, px, D + 1.1, pz); box(3.2, 0.14, 3.0, 0, D + 2.3, -6.8); box(2.9, 1.0, 0.12, 0, D + 0.5, -8.05);
  { const g = new THREE.CylinderGeometry(0.1, 0.16, 8, 8); g.translate(0, 4, 0); g.rotateZ(-0.9); g.rotateY(0.4); g.translate(0.4, D - 0.2, 2.5); parts.push(tint(g, rustFn)); }
  { const hub = new THREE.SphereGeometry(0.28, 10, 8); hub.translate(0, 0.9, -Lh - 0.35); parts.push(tint(hub, '#8a7a4a')); for (let k = 0; k < 3; k++) { const bl = new THREE.SphereGeometry(1, 10, 6); bl.scale(0.28, 0.75, 0.07); bl.translate(0, 0.75, 0); bl.rotateZ(k * TAU / 3); bl.rotateY(0.3); bl.translate(0, 0.9, -Lh - 0.35); parts.push(tint(bl, '#8a7a4a')); } box(0.1, 1.6, 0.9, 0, 1.2, -Lh - 1.0); }
  const wmat = oceanify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }), { caustic: 0.5, absorb: 0.3, grain: 0.28, bump: 7, key: 'wreck' });
  const wm = new THREE.Mesh(mergeGeometries(parts.map((g) => { if (!g.attributes.normal) g.computeVertexNormals(); return g; }), false), wmat); wm.castShadow = true; wm.receiveShadow = true; W.add(wm);
  const WP = { x: 14, z: 88 }; W.position.set(WP.x, terrainY(WP.x, WP.z) - 0.55, WP.z); W.rotation.set(0.05, 0.9, 0.3); scene.add(W); W.updateMatrixWorld(true); registerThumb('shipwreck', wm.geometry);
  const wl = (x, y, z) => W.localToWorld(new THREE.Vector3(x, y, z));
  add('shipwreck', wl(0, D + 0.4, Lh - 1.2), 1.6); add('shipwreck', wl(0, D + 1.4, -6.8), 1.6); add('shipwreck', wl(0, 0.9, -Lh - 0.5), 1.1);
  { const hp = hull.attributes.position, mk = (n) => { const o = []; for (let k = 0; k < n; k++) { const i = (rnd() * hp.count) | 0; _v.fromBufferAttribute(hp, i); if (_v.y < D * 0.55 && rnd() < 0.97) { k--; continue; } o.push({ p: W.localToWorld(_v.clone()), n: UP.clone() }); } return o; };
    dress('leatherCoral', [C.leatherCoral(21)], sway, mk(N(34)), 0.6, 1.3, 0.9, 0.65, 1.4, false); dress('seaFan', [C.seaFan(21, 0.02), C.seaFan(22, 0.85)], fanM, mk(N(22)), 1.0, 2.2, 1.0, 0.8, 0, false); dress('barrelSponge', [C.barrelSponge(21)], mat, mk(N(8)), 0.5, 1.0, 0.9, 0.75, 2.2, false); }
  const hold = wl(0, 1.5, 0.5), over = wl(0, D + 3, 0);

  // ---- residents of the wreck and the wall
  sch('glassfish', { x: hold.x, y: hold.y - 0.4, z: hold.z, r: 2.3, ry: 1.6 }, N(140));
  sch('giantGrouper', { x: hold.x, y: hold.y + 0.2, z: hold.z, r: 2.5, ry: 0.5 }, 1);
  sch('batfish', { x: over.x, y: over.y, z: over.z, r: 6, ry: 2 }, 5);
  sch('lionfish', { x: hold.x + 3, y: hold.y + 1.5, z: hold.z - 3, r: 2, ry: 0.6 }, 2);
  sch('bluestripeSnapper', { x: over.x - 6, y: over.y - 3.5, z: over.z + 4, r: 2.6, ry: 0.9 }, N(40));
  sch('sweetlips', { x: over.x + 5, y: over.y - 4, z: over.z - 5, r: 3, ry: 0.6 }, 3);
  sch('greyReefShark', { x: 0, y: -22, z: 66, r: 60, ry: 5 }, N(6));
  sch('clownTriggerfish', { x: -20, y: -18, z: 56, r: 12, ry: 4 }, 1);
  sch('regalAngelfish', { x: 24, y: -19, z: 56, r: 8, ry: 3 }, 2); sch('regalAngelfish', { x: -44, y: -17, z: 54, r: 8, ry: 3 }, 2);
  sch('fusilier', { x: 0, y: -15, z: 62, r: 55, ry: 4 }, N(80)); sch('bannerfish', { x: -30, y: -15, z: 58, r: 10, ry: 3 }, N(18));
  wall.forEach((m, i) => { const e = m.userData.ell, top = { x: e.x, y: e.y + e.sy * 0.75, z: e.z + 1.5 }; if (i % 5 === 1) sch('redtoothTrigger', { x: top.x, y: top.y + 1.2, z: top.z + 2, r: 3.2, ry: 2.2 }, N(40)); if (i % 4 === 0) sch('anthias', { x: top.x, y: top.y + 0.3, z: top.z, r: 2, ry: 1.4 }, N(26)); if (i % 6 === 3) sch('chromis', { x: top.x, y: top.y + 0.3, z: top.z, r: 1.6, ry: 1 }, N(24)); });

  // ---- the blue: a bait ball of sardines, tuna that attack it, and a tiger shark that only sometimes comes in
  const BALL = { x: -20, y: -11, z: 96 }, ball = sch('sardine', { x: BALL.x, y: BALL.y, z: BALL.z, r: 2.4, ry: 2.0 }, N(260));
  const tuna = sch('tuna', { x: BALL.x, y: BALL.y, z: BALL.z, r: 16, ry: 4 }, N(9));
  const AWAY = { x: 0, y: -20, z: 150 }, tiger = sch('tigerShark', { x: AWAY.x, y: AWAY.y, z: AWAY.z, r: 10, ry: 3 }, 1);
  const whale = more.schools.find((s) => s.key === 'whaleShark');
  const visitors = [{ s: tiger, back: { ...tiger.home }, msg: 'Something big is coming in from the blue' }, { s: tuna, back: null, msg: '' }];
  if (whale) visitors.push({ s: whale, back: { ...whale.home }, msg: 'A very large shadow is passing overhead' });
  let nextV = 22, cur = null, curT = 0, firstV = true; const _f = new THREE.Vector3();
  function update(dt, cam, night, time, say) {
    for (const s of schools) s.update(dt, cam, night);
    if (!dt) return;
    ball.home.x = BALL.x + Math.sin(time * 0.03) * 14; ball.home.z = BALL.z + Math.cos(time * 0.024) * 8; ball.home.y = BALL.y + Math.sin(time * 0.05) * 2;
    if (cur !== visitors[1]) { tuna.home.x = ball.home.x; tuna.home.y = ball.home.y; tuna.home.z = ball.home.z; }
    nextV -= dt;
    if (!cur && nextV < 0) { cur = firstV && whale ? visitors[visitors.length - 1] : visitors[(rnd() * visitors.length) | 0]; firstV = false; curT = 70; cam.getWorldDirection(_f); const h = cur.s.home; h.x = cam.position.x + _f.x * 16; h.z = cam.position.z + _f.z * 16; h.y = clamp(cam.position.y + 1, -30, -4); h.r = Math.min(h.r, 12); if (cur.msg && say) say(cur.msg); }
    if (cur) { curT -= dt; if (curT < 0) { if (cur.back) Object.assign(cur.s.home, cur.back); cur = null; nextV = rr(35, 70); } }
  }
  return { pick, schools, update, wreck: new THREE.Vector3(WP.x, W.position.y + 2, WP.z), wall };
}
