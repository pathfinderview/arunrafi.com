import * as THREE from 'three';
import { U, makeSurface, makeSnow, makePost, makeDayNight, setOceanLite } from './ocean.js';
import { terrainY, makeSand, rockPush, setLow } from './terrain.js';
import { buildReef } from './reef.js';
import { buildFish } from './fish.js';
import { buildMoreFish } from './morefish.js';
import { buildTopside } from './topside.js';
import { makeBubbles } from './bubbles.js';
import { createLearn } from './learn.js';
import * as audio from './audio.js';
import { createControls } from './controls.js';

const $ = (id) => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches || /[?&]touch/.test(location.search), isMobile = isTouch || innerWidth < 800; // ?touch: try the touch build on a laptop
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
// sharpness steps the frame-rate governor may move between (see frame()): start high, step down only if the device cannot keep up
// (full 2x on a laptop drops one frame in ten on an M4 for no visible gain under water, so the top step is 1.5)
const PR = [...new Set([1.5, 1.25, 1].map((v) => Math.min(devicePixelRatio || 1, v)))];
renderer.setPixelRatio(PR[0]);
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene(); scene.background = new THREE.Color('#1a7fa8');
const FOV = isMobile ? 72 : 62;
const camera = new THREE.PerspectiveCamera(FOV, innerWidth / innerHeight, 0.1, 500);
const BOAT = { x: 0, z: 21.2 }, SEAT = new THREE.Vector3(0.62, 1.12, BOAT.z);
camera.position.copy(SEAT);

if (/[?&]mute/.test(location.search)) audio.setMuted(true); // silent testing: add ?mute to the address
// ---- light
const sun = new THREE.DirectionalLight('#fff4dc', 2.6); sun.position.copy(U.uSunDir.value).multiplyScalar(80); sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 220 });
sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048); sun.shadow.radius = 4; sun.shadow.normalBias = 0.08; sun.shadow.bias = -0.0005;
const sunTarget = new THREE.Object3D(); scene.add(sunTarget); sun.target = sunTarget; scene.add(sun);
const hemi = new THREE.HemisphereLight('#8fdcee', '#0b3c5c', 1.3); scene.add(hemi);

// ---- world
setLow(isMobile);
const surface = makeSurface(); scene.add(surface); scene.add(makeSand(isMobile));
const snow = makeSnow(isMobile ? 900 : 1500); snow.material.uniforms.uPx.value = renderer.getPixelRatio(); scene.add(snow);
const bubbles = makeBubbles(isMobile ? 500 : 900, renderer.getPixelRatio()); scene.add(bubbles.pts);
const topside = buildTopside(scene, BOAT);
const reef = buildReef(scene, isMobile); const rocks = reef.rocks;
const fish = buildFish(scene, reef.spots, isMobile);
const more = buildMoreFish(scene, reef.spots, isMobile);
let night = false;
const pickables = reef.pick.concat(fish.pick, more.pick);
let deep = null;
const pDeep = import('./deep.js').then((m) => { deep = m.buildDeep(scene, reef.spots, rocks, more, isMobile); pickables.push(...deep.pick); window.__reef.deep = deep; }).catch((e) => console.warn('deep not loaded', e));
let fauna = null, smalls = null, world2 = null;
const pFauna = import('./fauna.js').then(async (m) => {
  fauna = m.buildFauna(scene, reef.spots, isMobile); pickables.push(...fauna.pick); window.__reef.fauna = fauna;
  const s = await import('./smalls.js'); smalls = s.buildSmalls(scene, reef.spots, pickables, isMobile); pickables.push(...smalls.pick); window.__reef.smalls = smalls;
}).catch((e) => console.warn('fauna not loaded', e));

// ---- warm-up: while you are still sitting on the boat, draw every object once into a tiny off-screen frame, so
// shaders are compiled and geometry is on the graphics card before you swim toward it (no hitch on first sight)
Promise.all([pDeep, pFauna]).then(async () => {
  try { const m = await import('./world2.js'); world2 = m.buildWorld2(scene, reef.spots, rocks, { fish, more, deep, fauna }, isMobile); pickables.push(...world2.pick); window.__reef.world2 = world2; } catch (e) { console.warn('world2 not loaded', e); }
  try {
  const list = []; scene.traverse((o) => { if (o.frustumCulled) { list.push(o); o.frustumCulled = false; } });
  const rt = new THREE.WebGLRenderTarget(32, 32); renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.setRenderTarget(null); rt.dispose();
  for (const o of list) o.frustumCulled = true; window.__reef.warm = true; } catch (e) { console.warn('warm-up skipped', e); } });

// ---- post + time of day
const post = makePost(renderer, scene, camera, isMobile);
const dayNight = makeDayNight({ sun, hemi, scene, renderer, post, surface });
const SUN_SVG = $('sun').innerHTML, MOON_SVG = '<svg viewBox="0 0 24 24"><path d="M15.5 3.5a8.5 8.5 0 1 0 5 15.3A9 9 0 0 1 15.5 3.5z"/></svg>';
let dayT = 0; const DAY = [330, 80, 170, 80]; // a slow day of its own: noon, dusk, night, dawn in seconds
const setPhase = (p) => { dayT = 0; dayNight.set(p); $('sun').innerHTML = dayNight.phase === 2 ? MOON_SVG : SUN_SVG; $('sun').style.transform = `rotate(${dayNight.phase * 90}deg)`; };
// the sun is a grown-up's control: a quick tap only wobbles it; press and hold while the ring fills to change the time
{ const sunEl = $('sun'), ringEl = $('sunRing'); let holdT = 0;
  const cancel = (wob) => { if (!holdT) return; clearTimeout(holdT); holdT = 0; ringEl.classList.remove('hold'); if (wob) { audio.tick(); sunEl.classList.remove('wob'); void sunEl.offsetWidth; sunEl.classList.add('wob'); } };
  sunEl.addEventListener('pointerdown', (e) => { e.preventDefault(); audio.wake(); cancel(false); ringEl.classList.add('hold'); holdT = setTimeout(() => { holdT = 0; ringEl.classList.remove('hold'); ringEl.classList.remove('done'); void ringEl.offsetWidth; ringEl.classList.add('done'); setPhase(dayNight.phase + 1); audio.chime(dayNight.phase + 2); }, 800); });
  sunEl.addEventListener('pointerup', () => cancel(true)); sunEl.addEventListener('pointerleave', () => cancel(false)); sunEl.addEventListener('pointercancel', () => cancel(false));
  sunEl.addEventListener('contextmenu', (e) => e.preventDefault()); }
addEventListener('keydown', (e) => { if (e.code === 'KeyN') setPhase(dayNight.phase + 1); if (e.code === 'KeyM') audio.toggleMute(); });

// ---- controls + learning
const clampPos = (p, vel) => {
  const r = Math.hypot(p.x, p.z); if (r > 140) { p.x *= 140 / r; p.z *= 140 / r; }
  const floor = terrainY(p.x, p.z) + 0.55; if (p.y < floor) { p.y = floor; if (vel && vel.y < 0) vel.y = 0; } if (p.y > -0.7) { p.y = -0.7; if (vel && vel.y > 0) vel.y = 0; }
  for (const m of rocks) rockPush(m.userData.ell, p, 0.5, vel); // with the velocity passed in, you slide along rock instead of grinding into it
};
// Gliding, not bumping: the sand lifts you as you skim it, the surface eases you back down, and a bommie ahead bends
// your path around itself before you ever touch it.
const _ahead = new THREE.Vector3(), _a0 = new THREE.Vector3();
const softSteer = (p, vel, dt, pushing) => {
  const sp = vel.length(); if (sp < 0.05 && !pushing) return;
  const h = p.y - terrainY(p.x + vel.x * 0.4, p.z + vel.z * 0.4) - 0.55; if (h < 1.1) vel.y += (1.1 - h) * (1.1 - h) * 7 * dt * Math.min(1, sp / 2);
  const top = -0.7 - p.y; if (top < 0.8 && vel.y > 0) vel.y -= (0.8 - top) * 6 * dt * vel.y;
  _a0.copy(p).addScaledVector(vel, 0.55); _ahead.copy(_a0); let hit = false;
  for (const m of rocks) if (rockPush(m.userData.ell, _ahead, 0.7)) hit = true;
  if (hit) { _ahead.sub(_a0); vel.addScaledVector(_ahead, Math.min(1, dt * 6)); if (pushing) { const pl = _ahead.length() || 1; camera.getWorldDirection(_fw); vel.y += Math.max(0, -_ahead.dot(_fw) / pl - 0.35) * Math.min(1, pl * 2) * 11 * dt; } // and always a little lift, so a rock met head-on is swum over, never a dead stop
    const s2 = vel.length(), cap = Math.max(sp, 2.2); if (s2 > cap) vel.multiplyScalar(cap / s2); }
};
const controls = createControls(camera, canvas, { yaw: Math.PI / 2, pitch: -0.06, pointerLock: true, isTouch, clamp: clampPos, soft: softSteer, speed: 5.5 });
controls.st.suspend = true;
let paused = false;
const taps = { onTap(key, p, pk) { reef.onTap(key, p); more.onTap(key, pk); if (smalls) smalls.onTap(key, pk); } };
// a touch that finds nothing still does something: the fish near your finger dart away from it and a few bubbles rise
const _mp = new THREE.Vector3();
const onMiss = (ray) => {
  let n = 0; for (const g of [fish, more, deep, world2]) if (g && g.schools) for (const sc of g.schools) n += sc.startle(ray.origin, ray.direction);
  bubbles.emit(_mp.copy(ray.origin).addScaledVector(ray.direction, 1.6), 5, 0.05, 0.5); if (n > 3) audio.swish();
};
// a first meeting: a burst of bubbles off the creature itself
const onDiscover = (pk, n, left) => { const big = n % 10 === 0 || left === 0; bubbles.emit(_mp.copy(pk.p), big ? 70 : 28, Math.min(1.2, Math.max(0.12, pk.r * 0.7)), big ? 1.6 : 1.1); since.found = 0; };
const since = { found: 0, input: 0 };
const learn = createLearn({ camera, controls, pickables, reef: taps, isTouch, getNight: () => night, clamp: clampPos, onPause: (p) => { paused = p; }, rocks: rocks.map((m) => m.userData.ell), onDiscover, onMiss });
controls.st.onTap = (nx, ny) => learn.tap(nx, ny);
// the water answers the finger in the same frame it lands: a ring opens under it
const ripples = [0, 1, 2].map(() => { const d = document.createElement('i'); d.className = 'rip'; $('ui').appendChild(d); return d; }); let ripI = 0;
controls.st.onDown = (x, y) => { audio.wake(); since.input = 0; const d = ripples[ripI = (ripI + 1) % ripples.length]; d.style.left = x + 'px'; d.style.top = y + 'px'; d.classList.remove('go'); void d.offsetWidth; d.classList.add('go'); };

function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); post.resize(); }
addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 350)); resize(); // iPad reports the old size for a moment after turning

// ---- the dive: sit on the gunwale, roll backwards, sink through your own bubbles
const intro = { phase: 'boat', t: 0, splashed: false, trail: 0 };
const ease = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const _p = new THREE.Vector3(), _fw = new THREE.Vector3();
$('dive').onclick = () => { audio.unlock(); $('start').classList.add('gone'); intro.phase = 'roll'; intro.t = 0; };
function runIntro(dt, time) {
  if (intro.phase === 'boat') { camera.position.set(SEAT.x, SEAT.y + Math.sin(time * 1.1) * 0.03, SEAT.z); controls.setLook(Math.PI / 2 + Math.sin(time * 0.23) * 0.07, -0.06 + Math.sin(time * 0.31) * 0.025); return; }
  const T = (intro.t += dt), a = ease(0, 0.95, T), s = ease(0.9, 2.5, T), f = ease(2.6, 6.4, T);
  let x = SEAT.x + 0.8 * a + 0.35 * s, y = SEAT.y - 0.92 * a * a - 3.0 * s, z = SEAT.z, yaw = Math.PI / 2, pitch = -0.06 + 1.33 * a - 0.12 * s;
  x = mix(x, 0, f); y = mix(y, -6.5, f); z = mix(z, 19.2, f); yaw = mix(yaw, 0, f); pitch = mix(pitch, -0.04, f);
  camera.position.set(x, y, z); controls.setLook(yaw, pitch);
  if (!intro.splashed && y < 0.02) { intro.splashed = true; audio.splash(); bubbles.emit(_p.set(x - 0.2, -0.35, z), isMobile ? 160 : 320, 0.75, 2.2); }
  if (intro.splashed && T < 4.2) { intro.trail -= dt; if (intro.trail < 0) { intro.trail = 0.07; bubbles.emit(_p.set(x - 0.3, y - 0.2, z), 7, 0.35, 1.2); } }
  if (T >= 6.4) { intro.phase = 'done'; controls.st.suspend = false; controls.st.enabled = true; $('dots').style.opacity = 1;
    const h = $('hint'); h.textContent = isTouch ? 'Drag to look · hold to swim · tap anything alive' : 'Drag or click to look · W A S D to swim · click anything alive'; h.style.opacity = 0.6; setTimeout(() => { h.style.opacity = 0; }, 9000); }
}

// ---- a soft ring that points out something you have not met yet, when you have stopped for a while or have gone a
// long time without a new find. If it is off to one side or behind you, a small glow at the edge of the screen leans that way.
const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), new THREE.MeshBasicMaterial({ color: '#ffe6a8', transparent: true, opacity: 0, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
ring.renderOrder = 20; ring.visible = false; scene.add(ring);
const seek = $('seek'), hintS = { until: 0, pk: null, rest: 6, shown: 0 }, _hq = new THREE.Quaternion();
let prevYaw = 0, prevPitch = 0;
function hintRing(time, dt) {
  const ls = learn.st, cs = controls.st;
  if (cs.speed > 0.6 || Math.abs(cs.yaw - prevYaw) + Math.abs(cs.pitch - prevPitch) > 0.004) since.input = 0; else since.input += dt;
  prevYaw = cs.yaw; prevPitch = cs.pitch; since.found += dt;
  if (ls.focus || intro.phase !== 'done' || !cs.enabled) { ring.visible = false; seek.style.opacity = 0; hintS.pk = null; hintS.rest = 5; since.input = 0; return; }
  hintS.rest -= dt;
  if (!hintS.pk && hintS.rest < 0 && (since.input > 6 || since.found > 40 || (learn.want && since.found > 14))) {
    camera.getWorldDirection(_fw); let best = null, bs = 1e9;
    for (const pk of pickables) { if (learn.found.has(pk.key)) continue; _p.subVectors(pk.p, camera.position); const d = _p.length(), wanted = pk.key === learn.want; if (d < 1.5 || d > (wanted ? 90 : 34) || pk.p.y > 0) continue; const s = d * (_p.dot(_fw) / d > 0.5 ? 1 : 2.2) * (pk.base ? 1.25 : 1) * (wanted ? 0.2 : 1); /* the one the last story pointed you to comes first */ if (s < bs) { bs = s; best = pk; } }
    if (best) { hintS.pk = best; hintS.until = time + 9; hintS.shown = 0; } else hintS.rest = 4;
  }
  if (hintS.pk) { const pk = hintS.pk, k = (hintS.until - time) / 9; if (k <= 0 || learn.found.has(pk.key)) { hintS.pk = null; hintS.rest = 10; since.found = Math.min(since.found, 22); ring.visible = false; seek.style.opacity = 0; return; }
    hintS.shown = Math.min(1, hintS.shown + dt * 1.6);
    _p.subVectors(pk.p, camera.position); const d = _p.length(); _p.applyQuaternion(_hq.copy(camera.quaternion).invert()); // into view space: x right, y up, -z ahead
    const half = Math.tan(camera.fov * Math.PI / 360), onScreen = _p.z < 0 && Math.abs(_p.x / -_p.z) < half * camera.aspect * 0.93 && Math.abs(_p.y / -_p.z) < half * 0.9;
    const pulse = 0.5 + 0.5 * Math.sin(time * 4), fade = Math.min(1, Math.max(0, k) * 6) * hintS.shown; // in quickly, out over the last second and a half
    ring.visible = onScreen; seek.style.opacity = onScreen ? 0 : (0.9 * fade).toFixed(2);
    if (onScreen) { ring.position.copy(pk.p); ring.quaternion.copy(camera.quaternion); ring.scale.setScalar(Math.max(pk.r * 1.5, d * 0.045) * (1 + 0.14 * pulse) * (1.5 - 0.5 * hintS.shown)); ring.material.opacity = 0.6 * fade * (0.6 + 0.4 * pulse); }
    else { const l = Math.hypot(_p.x, _p.y) || 1, ux = _p.x / l, uy = (_p.z > 0 ? _p.y * 0.3 : _p.y) / l, ul = Math.hypot(ux, uy) || 1, cx = ux / ul, cy = uy / ul; // behind you: say left or right, not up
      const rx = innerWidth / 2 - 44, ry = innerHeight / 2 - 64, m = 1 / Math.max(Math.abs(cx) / rx, Math.abs(cy) / ry);
      seek.style.transform = `translate(${(innerWidth / 2 + cx * m).toFixed(1)}px, ${(innerHeight / 2 - cy * m).toFixed(1)}px) rotate(${Math.atan2(-cy, cx).toFixed(3)}rad) scale(${(1 + 0.12 * pulse).toFixed(3)})`; }
  }
}

let last = performance.now(), breathT = 4, depthT = 0, zone = '';
const whisper = (msg) => { const h = $('hint'); h.classList.add('top'); h.textContent = msg; h.style.opacity = 0.7; setTimeout(() => { h.style.opacity = 0; }, 8000); };
// ---- frame-rate governor: if the device cannot hold a smooth rate, draw fewer pixels (one step at a time); if it has
// clearly settled with room to spare, try one step back up, once. Shadows refresh on alternate frames on tablets and phones.
// Steps, in order: sharpness (PR), then shadows (plain filtering, refreshed every third frame), then water detail
// (two-pass caustics, two-octave grain). The last two recompile shaders once, so the governor rests a moment after.
const gov = { lv: 0, max: PR.length + 1, acc: 0, n: 0, miss: 0, bad: 0, good: 0, ups: 0, frame: 0, ms: 16, rest: 2, shadowLite: false };
function setLevel(lv) {
  lv = Math.max(0, Math.min(gov.max, lv)); gov.lv = lv; gov.rest = 2;
  const pr = PR[Math.min(lv, PR.length - 1)]; if (pr !== renderer.getPixelRatio()) { renderer.setPixelRatio(pr); snow.material.uniforms.uPx.value = pr; bubbles.pts.material.uniforms.uPx.value = pr; resize(); }
  const sl = lv >= PR.length; if (sl !== gov.shadowLite) { gov.shadowLite = sl; renderer.shadowMap.type = sl ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap; sun.shadow.autoUpdate = !(sl || isMobile); scene.traverse((o) => { if (o.material && o.material.isMeshStandardMaterial) o.material.needsUpdate = true; }); }
  setOceanLite(lv >= PR.length + 1 ? 1 : 0);
}
// ---- pacing. Judder is uneven frames, not slow ones. So: learn the screen's own beat; step time in whole beats (no
// timer jitter in the motion); count frames that MISS a beat rather than averaging; and on a fast screen we cannot
// fill, hold an even half rate at full sharpness before giving up any sharpness.
const pace = { iv: 1000 / 60, hz: 60, buf: [], div: 1, tick: 0 }, RATES = [240, 165, 144, 120, 90, 75, 60, 50, 30];
function learnRate(real) {
  if (pace.buf.length >= 150 || real < 3 || real > 45) return; pace.buf.push(real); if (pace.buf.length % 50) return;
  const sorted = [...pace.buf].sort((a, b) => a - b), iv = sorted[(sorted.length * 0.2) | 0]; let best = 60;
  for (const r of RATES) if (Math.abs(1000 / r - iv) < Math.abs(1000 / best - iv)) best = r; pace.hz = best; pace.iv = 1000 / best;
}
function govern(real, beats) {
  if (intro.phase === 'boat' || real > 250) return; // not while waiting on the boat, and not across a pause
  gov.acc += real; if (beats > 1) gov.miss++; if (++gov.n < 60) return;
  const miss = gov.miss; gov.ms = gov.acc / gov.n; gov.acc = gov.n = gov.miss = 0;
  if (gov.rest > 0) { gov.rest--; gov.bad = gov.good = 0; return; }
  if (miss >= 2) { gov.good = 0; if (++gov.bad >= 2) { gov.bad = 0;
    if (pace.hz > 75 && pace.div === 1) { pace.div = 2; gov.rest = 1; } else if (gov.lv < gov.max) setLevel(gov.lv + 1); } }
  else { gov.bad = 0; if (miss === 0 && gov.lv > 0 && gov.ups < 1 && ++gov.good >= 20) { gov.good = 0; gov.ups++; setLevel(gov.lv - 1); } }
}
if (isMobile) sun.shadow.autoUpdate = false;
let lastRaf = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  learnRate(now - lastRaf); lastRaf = now;
  if (pace.div > 1 && (++pace.tick % pace.div)) return;
  const real = now - last; last = now;
  const beat = pace.iv * pace.div, beats = Math.max(1, Math.round(real / beat)), dt = real > 250 ? 0.016 : Math.min(0.05, beats * beat / 1000);
  if (!sun.shadow.autoUpdate) sun.shadow.needsUpdate = ++gov.frame % (gov.shadowLite ? 3 : 2) === 0 || gov.frame < 4;
  step(dt); govern(real, beats);
}
function step(dt) {
  const time = (U.uTime.value += dt);
  if (intro.phase !== 'done') runIntro(dt, time);
  else { dayT += dt; if (dayT > DAY[dayNight.phase]) setPhase(dayNight.phase + 1); }
  dayNight.update(dt); night = dayNight.night;
  controls.update(dt);
  const above = topside.update(time, camera); snow.visible = !above; post.state.mul = above ? 0 : 1 - 0.8 * U.uDepth.value;
  snow.material.uniforms.uSpark.value += (Math.min(1, controls.st.speed / 4) - snow.material.uniforms.uSpark.value) * (1 - Math.exp(-dt * 2));
  reef.update(time, dt, camera);
  // while you hold a creature the world does not freeze: it eases down to a slow drift and the edges of the view
  // darken a little, then everything eases back when you let go. Tap reactions still play at full speed.
  const ik = learn.st.k, wdt = dt * (1 - 0.92 * ik * ik * (3 - 2 * ik));
  post.state.dim = ik; camera.userData.holding = !!learn.st.focus;
  if (!calm) { const fv = FOV - 5 * ik; if (Math.abs(camera.fov - fv) > 0.01) { camera.fov = fv; camera.updateProjectionMatrix(); } }
  fish.update(wdt, camera, night); more.update(wdt, camera, night); if (deep) deep.update(wdt, camera, night, time, whisper); if (world2) world2.update(wdt, camera, night, time, whisper);
  if (fauna) fauna.update(wdt, camera, time, night);
  if (smalls) smalls.update(wdt, camera, time, night);
  // depth: the light fades and reddens out; below about seventeen metres, in the wreck, or at night, the torch comes on
  const cy = camera.position.y, dk = Math.min(1, Math.max(0, (-cy - 12) / 20)); U.uDepth.value += (dk - U.uDepth.value) * (1 - Math.exp(-dt * 2));
  const wantTorch = !above && intro.phase === 'done' && (cy < -17 || night || (deep && camera.position.distanceTo(deep.wreck) < 10)) ? 1 : 0; U.uTorch.value += (wantTorch - U.uTorch.value) * (1 - Math.exp(-dt * 3)); camera.getWorldDirection(U.uTorchDir.value);
  if (!above && intro.phase === 'done' && depthT - dt < 0) { // each place says its name as you swim into it
    const p = camera.position, z = world2 && p.distanceTo(world2.pinnacle) < 24 ? 'The pinnacle' : world2 && p.distanceTo(world2.cave) < 9 ? 'The cave' : world2 && p.distanceTo(world2.station) < 11 ? 'The cleaning station' : p.z < 44 ? (p.x < -38 ? 'The seagrass meadow' : 'The coral garden') : deep && p.distanceTo(deep.wreck) < 20 ? 'The shipwreck' : p.z < 64 ? 'The wall' : 'The open blue';
    if (z !== zone) { const first = !zone; zone = z; if (!first && !learn.st.focus) whisper(z); } }
  if (!above && (depthT -= dt) < 0) { depthT = 0.4; $('title').textContent = intro.phase === 'done' ? `Reef · ${Math.round(-cy)} m` : 'Reef'; }
  learn.update(dt); hintRing(time, dt);
  // the diver breathes: a slow inhale, then bubbles past the mask
  if (intro.phase === 'done' && !paused) { breathT -= dt; if (breathT < 0) { breathT = 6.5; audio.breathe(); setTimeout(() => { camera.getWorldDirection(_fw); _p.copy(camera.position).addScaledVector(_fw, 0.35); _p.y -= 0.28; bubbles.emit(_p, 16, 0.12, 0.8); }, 1900); } }
  bubbles.update(dt, time);
  audio.update(controls.st.speed, camera.position.y, night);
  sunTarget.position.copy(camera.position); sun.position.copy(U.uSunDir.value).multiplyScalar(90).add(camera.position);
  post.render();
}
requestAnimationFrame(frame);
window.__reef = { pace, gov, govern, setLevel, PR, since, hintS, audio, step, scene, camera, renderer, U, post, controls, reef, fish, more, learn, pickables, dayNight, setPhase, intro, bubbles, topside };
