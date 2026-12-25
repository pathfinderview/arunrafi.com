// More world: a fuller reef where you land, and three new places to find. The Pinnacle (a thila rising from the deep,
// wrapped in a slow tornado of trevally), the Cave (a swim-through at the foot of the wall, with sharks asleep inside),
// the Cleaning Station (mantas queueing over a coral head), plus hammerheads and a sperm whale and calf out in the blue.
import * as THREE from 'three';
import { School, SPECIES } from './fish.js';
import { coralMat, instanced, orientQ } from './reef.js';
import * as C from './corals.js';
import { terrainY, makeRock } from './terrain.js';
import { srand, rnd, rr, noise3 } from './noise.js';
import { registerThumb } from './thumbs.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _c = new THREE.Color(), TAU = Math.PI * 2;
const fin = (p) => p !== 'body';
const stripe = (v, n, w) => Math.abs((((v + 0.5) * n) % 1 + 1) % 1 - 0.5) < w;

// bolt an extra rigid part (a hammer, a bill) onto a generated fish body
function addPart(geo, part, hex) {
  const a = geo.index ? geo.toNonIndexed() : geo.clone(), b = part.index ? part.toNonIndexed() : part, n = b.attributes.position.count;
  const col = new Float32Array(n * 3); _c.set(hex); for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', b.attributes.position.clone()); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('sw', new THREE.BufferAttribute(new Float32Array(n), 1)); g.setAttribute('aFin', new THREE.BufferAttribute(new Float32Array(n), 1));
  for (const k of Object.keys(a.attributes)) if (!g.attributes[k]) a.deleteAttribute(k);
  const m = mergeGeometries([a, g], false); m.computeVertexNormals(); return m;
}

export const NEW_KEYS = ['bigeyeTrevally', 'giantTrevally', 'titanTriggerfish', 'soldierfish', 'whitetipReefShark', 'nurseShark', 'hammerheadShark', 'sailfish', 'remora', 'scorpionfish', 'spermWhale', 'thePinnacle', 'theCave', 'cleaningStation', 'theWall'];

function defineSpecies() {
  const shark = SPECIES.greyReefShark;
  Object.assign(SPECIES, {
    bigeyeTrevally: { len: 0.6, h: 0.3, w: 0.12, nx: 24, nr: 8, beat: 5, amp: 0.04, n: 120, behaviour: 'vortex', speed: 0.75, flee: 0, round: 0.62, taper: 0.95, ped: 0.05, pelvic: false, eye: 0.022,
      dorsal: { t0: 0.2, t1: 0.6, h: (s) => 0.03 + 0.1 * Math.max(0, 1 - Math.abs(s - 0.85) * 4), lean: 0.8 }, anal: { t0: 0.2, t1: 0.5, h: (s) => 0.03 + 0.08 * Math.max(0, 1 - Math.abs(s - 0.85) * 4), lean: 0.8 }, caudal: { len: 0.26, hb: 0.12, hc: 0.6, fork: 0.85 },
      color: (x, y, z, p) => { if (p === 'caudal') return _c.set('#3a4046'); if (fin(p)) return _c.set(y > 0.6 ? '#f2f4f2' : '#59646b'); return _c.set(y > 0.18 ? '#5f6f78' : '#cfd8dc'); } },
    giantTrevally: { len: 1.3, h: 0.36, w: 0.15, nx: 34, nr: 10, beat: 3.2, amp: 0.04, n: 3, behaviour: 'wander', speed: 1.5, flee: 0, round: 0.55, taper: 0.92, topK: 1.2, ped: 0.05, pelvic: false, eye: 0.03,
      dorsal: { t0: 0.2, t1: 0.6, h: (s) => 0.03 + 0.12 * Math.max(0, 1 - Math.abs(s - 0.85) * 4), lean: 0.8 }, anal: { t0: 0.2, t1: 0.5, h: (s) => 0.03 + 0.1 * Math.max(0, 1 - Math.abs(s - 0.85) * 4), lean: 0.8 }, caudal: { len: 0.26, hb: 0.12, hc: 0.62, fork: 0.85 }, pectoral: { t: 0.62, len: 0.22, y: -0.05, rays: 4, a0: 0.1, a1: 0.9, droop: 1.6 },
      color: (x, y, z, p) => { if (fin(p)) return _c.set('#3d444a'); return _c.set(y > 0.1 ? '#6b757b' : y < -0.25 ? '#dfe4e4' : '#a4adb1'); } },
    titanTriggerfish: { len: 0.65, h: 0.52, w: 0.17, nx: 30, beat: 1.5, amp: 0.006, finWave: 1, n: 1, behaviour: 'wander', speed: 0.4, flee: 0, round: 0.45, taper: 1.0, eyeT: 0.76, eyeY: 0.3, eye: 0.016,
      dorsal: { t0: 0.18, t1: 0.52, h: () => 0.16, lean: 0.3, soft: true }, dorsal2: { t0: 0.6, t1: 0.68, h: () => 0.14, lean: 0.6 }, anal: { t0: 0.18, t1: 0.5, h: () => 0.15, soft: true }, caudal: { len: 0.17, hb: 0.3, hc: 0.5, fork: 0.1 }, pectoral: { t: 0.6, len: 0.13, y: 0.05, rays: 4, a0: -0.2, a1: 1.0 },
      color: (x, y, z, p) => { if (fin(p)) return _c.set(Math.abs(y) > 0.8 || x < -0.66 ? '#1d1c18' : '#e6c23c'); if (x > 0.4) return _c.set('#e0c768'); if (Math.abs(x - 0.33) < 0.035 && y < 0.25) return _c.set('#22211c'); const sc = stripe(x + y * 0.6, 14, 0.2) || stripe(x - y * 0.6, 14, 0.2); return _c.set(sc ? '#4b5236' : y < -0.28 ? '#d8c66a' : '#b9a94a'); } },
    soldierfish: { len: 0.2, h: 0.44, w: 0.15, nx: 16, nr: 8, beat: 4, amp: 0.035, n: 26, behaviour: 'hover', speed: 0.12, flee: 1.0, round: 0.55, taper: 0.9, eyeT: 0.84, eyeY: 0.16, eye: 0.013, night: 'active',
      dorsal: { t0: 0.24, t1: 0.82, h: (s) => 0.1 + 0.06 * Math.abs(Math.sin(s * 18)), lean: 0.4 }, anal: { t0: 0.2, t1: 0.5, h: () => 0.1 }, caudal: { len: 0.24, hb: 0.25, hc: 0.5, fork: 0.6 },
      color: (x, y, z, p) => { if (fin(p)) return _c.set(Math.abs(y) > 0.82 ? '#f6f1ea' : '#d43a2e'); if (Math.abs(x - 0.3) < 0.03) return _c.set('#7a1a16'); return _c.set(stripe(y, 9, 0.12) ? '#b82a22' : '#e4473a'); } },
    whitetipReefShark: { ...shark, len: 1.5, n: 1, behaviour: 'hover', speed: 0.035, flee: 0, beat: 0.5, amp: 0.008,
      color: (x, y, z, p) => { if (fin(p)) return _c.set(Math.abs(y) > 0.72 || x < -0.66 ? '#f3f1ea' : '#7d766a'); if (y < -0.14) return _c.set('#e9e6da'); return _c.set(noise3(x * 14, y * 9, z * 9) > 0.7 ? '#5f594f' : '#8a8376'); } },
    nurseShark: { ...shark, len: 2.4, h: 0.15, w: 0.17, n: 1, behaviour: 'hover', speed: 0.02, flee: 0, beat: 0.35, amp: 0.006, round: 0.62,
      color: (x, y, z, p) => { if (fin(p)) return _c.set('#9c8358'); return _c.set(y < -0.16 ? '#dccfae' : '#a98f62'); } },
    hammerheadShark: { ...shark, len: 2.6, n: 9, behaviour: 'school', speed: 0.9, flee: 0, beat: 2.2,
      add: (g, S) => { const L = S.len, head = new THREE.BoxGeometry(0.075 * L, 0.02 * L, 0.3 * L, 1, 1, 8); const p = head.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i) / (0.15 * L); p.setX(i, p.getX(i) - 0.03 * L * z * z); } head.translate(0.475 * L, 0.004 * L, 0); return addPart(g, head, '#8f8c7c'); },
      color: (x, y, z, p) => { if (fin(p)) return _c.set(x < -0.66 ? '#5e5c52' : '#8a8778'); return _c.set(y < -0.12 ? '#efeee6' : '#918e7e'); } },
    sailfish: { len: 2.4, h: 0.15, w: 0.1, nx: 44, nr: 10, beat: 6, amp: 0.035, waveK: 5, n: 2, behaviour: 'wander', speed: 2.4, flee: 0, round: 0.8, taper: 1.0, ped: 0.03, pelvic: false, eye: 0.03, eyeT: 0.86,
      dorsal: { t0: 0.3, t1: 0.86, h: (s) => 0.1 + 0.34 * Math.pow(Math.sin(Math.min(1, s * 1.05) * Math.PI), 0.6), lean: 0.25 }, anal: { t0: 0.24, t1: 0.36, h: () => 0.06, lean: 0.8 }, caudal: { len: 0.2, hb: 0.03, hc: 0.62, fork: 0.92 }, pectoral: { t: 0.74, len: 0.14, y: -0.1, rays: 3, a0: 0.2, a1: 0.8, droop: 1.4 },
      add: (g, S) => { const L = S.len, bill = new THREE.ConeGeometry(0.012 * L, 0.24 * L, 6); bill.rotateZ(-Math.PI / 2); bill.translate(0.6 * L, 0.012 * L, 0); return addPart(g, bill, '#2a3550'); },
      color: (x, y, z, p) => { if (p === 'dorsal') return _c.set(Math.sin(x * 60) * Math.sin(y * 22) > 0.72 ? '#0d1530' : '#27459a'); if (fin(p)) return _c.set('#1c2f66'); if (y > 0.05) return _c.set(stripe(x, 18, 0.08) ? '#5f86c8' : '#203f80'); return _c.set('#d7dde4'); } },
    remora: { len: 0.38, h: 0.17, w: 0.13, nx: 18, nr: 8, beat: 5, amp: 0.04, n: 3, behaviour: 'station', speed: 1.4, flee: 0, round: 0.8, taper: 1.0, pelvic: false, eye: 0.007,
      dorsal: { t0: 0.2, t1: 0.5, h: () => 0.06, lean: 0.5 }, anal: { t0: 0.2, t1: 0.5, h: () => 0.06, lean: 0.5 }, caudal: { len: 0.16, hb: 0.1, hc: 0.3, fork: 0.2 },
      color: (x, y, z, p) => { if (fin(p)) return _c.set('#33383b'); return _c.set(Math.abs(y) < 0.22 ? '#22272a' : '#b9bfbf'); } },
    scorpionfish: { len: 0.3, h: 0.44, w: 0.34, nx: 22, nr: 10, beat: 0.6, amp: 0.004, n: 1, behaviour: 'station', speed: 0, flee: 0, round: 0.5, taper: 0.95, eyeT: 0.8, eyeY: 0.26, eye: 0.008,
      dorsal: { t0: 0.25, t1: 0.86, h: (s) => 0.1 + 0.14 * Math.abs(Math.sin(s * Math.PI * 9)), lean: 0.3 }, anal: { t0: 0.2, t1: 0.44, h: () => 0.1 }, caudal: { len: 0.2, hb: 0.3, hc: 0.5, fork: -1 }, pectoral: { t: 0.62, len: 0.3, y: -0.12, rays: 8, a0: -0.4, a1: 1.3, droop: 0.9 },
      color: (x, y, z, p) => { const m = noise3(x * 11 + 3, y * 9, z * 8), k = noise3(x * 30, y * 30, z * 30); return _c.set(m > 0.66 ? '#c9b7a2' : m > 0.5 ? '#a4584a' : k > 0.62 ? '#8a6a76' : '#6e4236'); } },
  });
}

// sperm whale: a lofted body with the huge square head, a low hump, small paddles and broad flukes. Unit length, nose at +x.
function spermWhaleGeo() {
  const NX = 44, NR = 16, pos = [], col = [], sw = [], idx = [];
  const ss = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); };
  const dark = new THREE.Color('#4b5157'), pale = new THREE.Color('#8f979b'), scar = new THREE.Color('#646b70');
  for (let i = 0; i <= NX; i++) { const t = i / NX; // 0 nose .. 1 tail stock
    const nose = Math.pow(Math.min(1, t / 0.035), 0.3), ry = (0.078 + 0.012 * ss(0.05, 0.4, t)) * nose * (1 - 0.86 * ss(0.42, 1, t)) + 0.01, rz = ry * (0.72 + 0.2 * ss(0.3, 0.55, t)) * (1 - 0.35 * ss(0.8, 1, t));
    const x = 0.5 - t, yc = -0.012 * ss(0, 0.3, t) + 0.012 * ss(0.4, 1, t);
    for (let j = 0; j < NR; j++) { const a = j / NR * TAU, cy = Math.cos(a), sz = Math.sin(a), sq = t < 0.3 ? 0.55 : 0.85; // the head is squarish
      const ey = Math.sign(cy) * Math.pow(Math.abs(cy), sq), ez = Math.sign(sz) * Math.pow(Math.abs(sz), sq);
      let y = yc + ey * ry; if (t > 0.6 && t < 0.72 && cy > 0.9) y += 0.012 * Math.sin((t - 0.6) / 0.12 * Math.PI); // the hump
      pos.push(x, y, ez * rz);
      _c.copy(dark); if (cy < -0.5 && t < 0.3) _c.lerp(pale, 0.7); if (t > 0.34 && Math.sin(t * 150 + ey * 3) > 0.75) _c.lerp(scar, 0.5); col.push(_c.r, _c.g, _c.b); sw.push(Math.pow(ss(0.45, 1, t), 1.3)); } }
  for (let i = 0; i < NX; i++) for (let j = 0; j < NR; j++) { const a = i * NR + j, b = i * NR + (j + 1) % NR, c = a + NR, d = b + NR; idx.push(a, c, b, b, c, d); }
  const cap = (i, flip) => { const c = pos.length / 3, t = i / NX; pos.push(0.5 - t, 0, 0); col.push(dark.r, dark.g, dark.b); sw.push(i ? 1 : 0); for (let j = 0; j < NR; j++) { const a = i * NR + j, b = i * NR + (j + 1) % NR; flip ? idx.push(c, b, a) : idx.push(c, a, b); } }; cap(0, false); cap(NX, true);
  const flat = (pts, w) => { const b = pos.length / 3; for (const [x, y, z] of pts) { pos.push(x, y, z); col.push(dark.r * 0.9, dark.g * 0.9, dark.b * 0.9); sw.push(w); } for (let k = 1; k < pts.length - 1; k++) idx.push(b, b + k, b + k + 1, b, b + k + 1, b + k); };
  for (const s of [-1, 1]) { flat([[-0.5, 0.012, 0], [-0.565, 0.012, s * 0.135], [-0.6, 0.012, s * 0.12], [-0.56, 0.012, s * 0.01]], 1); // flukes
    flat([[0.2, -0.05, s * 0.06], [0.15, -0.085, s * 0.1], [0.12, -0.08, s * 0.095], [0.14, -0.05, s * 0.055]], 0); } // paddles
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('sw', new THREE.Float32BufferAttribute(sw, 1));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}

export function buildWorld2(scene, env, rocks, { fish, more, deep, fauna }, isMobile) {
  srand(777); defineSpecies();
  const pick = [], schools = [], acts = [], M = isMobile ? 0.45 : 1, N = (n) => Math.max(1, Math.round(n * M));
  const sch = (key, home, n) => { const s = new School(key, SPECIES[key], home, env, { n }); scene.add(s.mesh); schools.push(s); pick.push(...s.pick); return s; };
  const mat = coralMat({ absorb: 0.12 }), matSway = coralMat({ sway: 0.05, absorb: 0.12 }), matFan = coralMat({ sway: 0.04, side: THREE.DoubleSide, absorb: 0.12 });
  const tint = (k = 1.4, sat = 0.8, lit = 0.56) => new THREE.Color().setHSL([0.95, 0.88, 0.8, 0.6, 0.5, 0.16, 0.1, 0.04][(rnd() * 8) | 0] + rr(-0.02, 0.02), sat, lit * rr(0.9, 1.1)).multiplyScalar(k);
  const put = (geos, spots, sMin, sMax, up, m = mat, tinted = true, shadow = false) => { const per = geos.map(() => []); spots.forEach((sp, i) => per[i % geos.length].push({ p: sp.p, q: orientQ(sp.n, up), s: rr(sMin, sMax), c: tinted ? tint() : null })); per.forEach((items, i) => { if (items.length) { const im = instanced(geos[i], m, items, shadow); im.computeBoundingSphere(); scene.add(im); } }); };
  const rock = (seed, x, y, z, sx, sy, sz) => { const m = makeRock(seed, x, z, sx, sy, sz); m.position.y = y; m.userData.ell.y = y; scene.add(m); m.updateMatrixWorld(true); rocks.push(m); env.rocks.push(m.userData.ell); return m; };
  const place = (key, p, r) => pick.push({ key, p, r, base: true });
  const FANS = [C.seaFan(11, 0.0), C.seaFan(12, 0.85), C.seaFan(13, 0.08), C.seaFan(14, 0.93)], LEATHER = [C.leatherCoral(11), C.leatherCoral(12)], TABLE = [C.tableCoral(11), C.tableCoral(12)], BRAIN = [C.brainCoral(11, 30, true), C.brainCoral(12, 30, true)], KNOB = [C.brainCoral(13, 14, true), C.brainCoral(14, 14, true)], BARREL = [C.barrelSponge(11)];
  const dress = (list, k = 1) => { // make bare rock into living reef
    put(FANS, env.rockSpots(list, N(46 * k), -0.4, 0.6, 1.1), 1.2, 2.8, 1.0, matFan, false);
    put(LEATHER, env.rockSpots(list, N(40 * k), 0.2, 1, 1.0), 0.8, 1.8, 0.7, matSway);
    put(TABLE, env.rockSpots(list, N(16 * k), 0.6, 1, 2.2), 0.7, 1.6, 0.85, mat, true, true);
    put(BRAIN, env.rockSpots(list, N(26 * k), 0.3, 1, 1.2), 0.4, 1.0, 0.6);
    put(KNOB, env.rockSpots(list, N(420 * k), 0.0, 1, 0.25), 0.1, 0.34, 0.25);
    put(BARREL, env.rockSpots(list, N(8 * k), 0.5, 1, 1.8), 0.7, 1.5, 0.8);
  };

  // ---- a fuller reef where you land: coral over the open sand, and fish at eye level from the first second
  const S0 = { x: 0, z: 12 };
  put(TABLE, env.sandSpots(S0.x, S0.z, 24, N(14), 2.4), 0.7, 1.5, 0.9, mat, true, true);
  put(BRAIN, env.sandSpots(S0.x, S0.z, 26, N(26), 1.5), 0.4, 1.1, 0.8);
  put(LEATHER, env.sandSpots(S0.x, S0.z, 26, N(30), 1.2), 0.8, 1.7, 0.9, matSway);
  put(FANS, env.sandSpots(S0.x, S0.z, 24, N(12), 2.0), 1.2, 2.2, 1.0, matFan, false);
  put(BARREL, env.sandSpots(S0.x, S0.z, 26, N(7), 3), 0.8, 1.6, 0.9);
  const big = env.big;
  for (let i = 0; i < Math.min(6, big.length); i++) { const e = big[i].userData.ell; sch(i % 2 ? 'chromis' : 'anthias', { x: e.x, y: e.y + e.sy * 0.8, z: e.z, r: 2.2, ry: 1.5 }, N(40)); }
  sch('bluestripeSnapper', { x: -3, y: -8.6, z: 13, r: 3.2, ry: 1.1 }, N(110));
  sch('fusilier', { x: 0, y: -4.5, z: 12, r: 34, ry: 2.2 }, N(150));
  sch('sergeantMajor', { x: 0.5, y: -2.2, z: 21, r: 5, ry: 1.2 }, N(40)); // under the boat
  sch('bannerfish', { x: 8, y: -6.5, z: 6, r: 8, ry: 2 }, N(20));

  // ---- the Pinnacle: a tower of rock from thirty-four metres up to nine, out past the wreck
  const PX = -50, PZ = 104, pf = terrainY(PX, PZ);
  const pin = [rock(901, PX, pf + 5, PZ, 9.5, 9, 8.5), rock(902, PX + 1, pf + 13.5, PZ - 0.5, 6.8, 8, 6.2), rock(903, PX - 0.5, pf + 20.5, PZ + 0.6, 4.6, 6.5, 4.4), rock(904, PX + 0.4, pf + 25.2, PZ, 3.0, 3.6, 3.0)];
  dress(pin, 1.5);
  const pTop = new THREE.Vector3(PX, pf + 27.5, PZ); place('thePinnacle', new THREE.Vector3(PX, pf + 20, PZ), 5); registerThumb('thePinnacle', pin[2].geometry);
  sch('bigeyeTrevally', { x: PX, y: pTop.y - 5, z: PZ, r: 9, ry: 5 }, N(150));
  sch('giantTrevally', { x: PX, y: pTop.y - 6, z: PZ, r: 20, ry: 5 }, 3);
  sch('anthias', { x: PX, y: pTop.y - 1, z: PZ, r: 3.2, ry: 2 }, N(60)); sch('anthias', { x: PX + 5, y: pTop.y - 9, z: PZ + 2, r: 3, ry: 2.5 }, N(50)); sch('chromis', { x: PX - 5, y: pTop.y - 12, z: PZ - 2, r: 3, ry: 2.5 }, N(50));
  sch('redtoothTrigger', { x: PX + 2, y: pTop.y + 1, z: PZ + 3, r: 6, ry: 3 }, N(70)); sch('fusilier', { x: PX, y: pTop.y - 3, z: PZ, r: 26, ry: 4 }, N(90));
  { const sp = env.rockSpots(pin.slice(1), 2, 0.5, 1, 0.4); sp.forEach((s) => sch('scorpionfish', { x: s.p.x + s.n.x * 0.13, y: s.p.y + s.n.y * 0.13, z: s.p.z + s.n.z * 0.13, r: 0.02, ry: 0.02 }, 1)); }
  // the titan triggerfish guards a nest on the sand: swim over it and it comes straight at you
  const nest = { x: PX + 13, z: PZ - 7 }; nest.y = terrainY(nest.x, nest.z) + 1.3;
  const titan = sch('titanTriggerfish', { x: nest.x, y: nest.y, z: nest.z, r: 2.6, ry: 0.6 }, 1); let warned = 0;
  acts.push((dt, cam, t, night, say) => { const f = titan.fish[0], d = Math.hypot(cam.position.x - nest.x, cam.position.z - nest.z), up = cam.position.y - nest.y; warned -= dt;
    if (d < 3.5 + up * 0.5 && up < 9 && !cam.userData.holding) { f.target.copy(cam.position); f.timer = 0.5; f.spook = 0.3; (f.fleeV || (f.fleeV = new THREE.Vector3())).subVectors(cam.position, f.p).setLength(2.6); if (warned < 0) { warned = 40; if (say) say('A titan triggerfish is guarding its nest. Swim away sideways, not up'); } } });

  // ---- the Cave: a swim-through at the foot of the wall. Dark inside; the torch finds who is sleeping there.
  const CX = 34, CZ = 68, cf = terrainY(CX, CZ);
  const cave = [rock(911, CX - 7.2, cf + 2.2, CZ, 4.2, 6.5, 6.5), rock(912, CX + 7.2, cf + 2.2, CZ + 0.5, 4.2, 6.5, 6.5), rock(913, CX, cf + 8.4, CZ, 10.5, 3.4, 7.5), rock(914, CX - 3, cf + 6.4, CZ - 6.4, 7, 5, 3)];
  dress(cave, 0.8);
  place('theCave', new THREE.Vector3(CX, cf + 2.6, CZ + 5.5), 3.2); registerThumb('theCave', cave[2].geometry);
  sch('soldierfish', { x: CX, y: cf + 3.6, z: CZ - 1, r: 2.4, ry: 1.1 }, N(30));
  sch('whitetipReefShark', { x: CX - 1.6, y: cf + 0.8, z: CZ + 1, r: 0.25, ry: 0.02 }, 1);
  sch('nurseShark', { x: CX + 1.8, y: cf + 0.85, z: CZ - 1.5, r: 0.2, ry: 0.02 }, 1);
  sch('glassfish', { x: CX, y: cf + 2.2, z: CZ + 2.5, r: 2.2, ry: 1.2 }, N(120));
  { const sp = env.rockSpots(cave.slice(0, 2), 1, 0.4, 1, 0.4)[0]; if (sp) sch('scorpionfish', { x: sp.p.x + sp.n.x * 0.13, y: sp.p.y + sp.n.y * 0.13, z: sp.p.z + sp.n.z * 0.13, r: 0.02, ry: 0.02 }, 1); }

  // ---- the wall itself is a place to find (anywhere along its face)
  for (const x of [-60, -30, 0, 30, 60]) place('theWall', new THREE.Vector3(x, -21, 59.5), 5); registerThumb('theWall', (deep.wall[0] || pin[0]).geometry);

  // ---- the Cleaning Station: a tall coral head at the far edge of the garden; mantas circle it, mouths open, to be cleaned
  const QX = -27, QZ = -47, qf = terrainY(QX, QZ);
  const st = [rock(921, QX, qf + 1.6, QZ, 3.4, 4.6, 3.2)]; dress(st, 0.45);
  const qTop = new THREE.Vector3(QX, qf + 4.6, QZ); place('cleaningStation', qTop, 2.4); registerThumb('cleaningStation', st[0].geometry);
  sch('cleanerWrasse', { x: QX, y: qTop.y + 0.5, z: QZ, r: 0.5, ry: 0.4 }, 5); sch('anthias', { x: QX, y: qTop.y, z: QZ, r: 2.4, ry: 1.4 }, N(50));
  if (fauna.swimmer && fauna.A) for (let i = 0; i < 2; i++) { const a0 = i * Math.PI, R = 6.5 + i * 2.5, pts = []; for (let k = 0; k < 8; k++) { const a = a0 + k / 8 * TAU; pts.push(new THREE.Vector3(QX + Math.cos(a) * R, qTop.y + 2.2 + i * 1.3 + 0.5 * Math.sin(a * 2), QZ + Math.sin(a) * R)); }
    const pat = fauna.swimmer('reefManta', fauna.A.reefManta, { len: 2.2, beat: 1.1, amp: 0.22, axis: 1, waveK: 1.6, rough: 0.55 }, pts, 0.9, { turn: 0.7, floor: 3, r: 1.9, bankK: 2, margin: 0.4 }); if (pat) pick.push({ key: 'reefManta', p: pat.p, r: 1.9 }); }

  // ---- out in the blue: hammerheads schooling deep, sailfish working the sardine ball, remoras on the whale shark, and the whales
  sch('hammerheadShark', { x: -8, y: -27, z: 122, r: 34, ry: 3 }, N(9));
  const ball = deep.schools.find((s) => s.key === 'sardine'), sail = sch('sailfish', { x: -20, y: -10, z: 96, r: 15, ry: 3 }, 2);
  const ws = more.schools.find((s) => s.key === 'whaleShark'), rem = ws ? sch('remora', { x: 0, y: -8, z: 60, r: 0.3, ry: 0.2 }, 3) : null;
  acts.push(() => { if (ball) { sail.home.x = ball.home.x; sail.home.y = ball.home.y + 1; sail.home.z = ball.home.z; } if (rem) { const f = ws.fish[0]; rem.home.x = f.p.x - f.f.x * 0.6; rem.home.y = f.p.y - 0.75; rem.home.z = f.p.z - f.f.z * 0.6; } });
  if (fauna.swimmer) { const wg = spermWhaleGeo(), loop = [[-18, -15, 124], [20, -19, 132], [58, -16, 122], [74, -12, 104], [40, -9, 100], [4, -11, 108]];
    for (const [len, off, r] of [[11, [0, 0, 0], 4.2], [4.6, [2.6, -1.6, 2.2], 1.8]]) { const g = wg.clone(); g.scale(len, len, len);
      const pat = fauna.swimmer('spermWhale', () => g, { len, beat: 0.55, amp: 0.045, axis: 1, waveK: 2.2, rough: 0.75 }, loop.map(([x, y, z]) => new THREE.Vector3(x + off[0], y + off[1], z + off[2])), 1.0, { turn: 0.32, floor: 5, r, breathes: true, bankK: 1.2, margin: 2 }); if (pat) pick.push({ key: 'spermWhale', p: pat.p, r }); } }

  let told = 0;
  function update(dt, cam, night, time, say) {
    for (const s of schools) s.update(dt, cam, night);
    if (!dt) return; for (const a of acts) a(dt, cam, time, night, say);
    told -= dt; if (told < 0 && say && cam.position.z > 84 && cam.position.x < -10 && cam.position.distanceTo(pTop) > 26 && cam.position.distanceTo(pTop) < 60) { told = 240; say('Something tall is standing in the blue, off to the west'); }
  }
  return { pick, schools, update, pinnacle: pTop, cave: new THREE.Vector3(CX, cf + 3, CZ), station: qTop };
}
