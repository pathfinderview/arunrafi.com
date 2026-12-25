// Tap-to-learn: picking, the camera glide, name and caption, found dots, and the field guide.
import * as THREE from 'three';
import { FACTS } from './facts.js';
import * as audio from './audio.js';
import { THUMBS } from './thumbs.js';
import { rockRadius } from './terrain.js';

// Deeper content, if present: three more facts for every species, what it eats, where in India to see it, who to
// look for next, and the facts for the newer animals and places.
let MORE = {};
const NEW_KEYS = ['bigeyeTrevally', 'giantTrevally', 'titanTriggerfish', 'soldierfish', 'whitetipReefShark', 'nurseShark', 'hammerheadShark', 'sailfish', 'remora', 'scorpionfish', 'spermWhale', 'thePinnacle', 'theCave', 'cleaningStation', 'theWall'];
try { const m = await import('./facts-more.js'); MORE = m.MORE || {}; for (const k of NEW_KEYS) if (m.NEW_FACTS && m.NEW_FACTS[k]) FACTS[k] = m.NEW_FACTS[k]; } catch (e) { console.warn('more facts not loaded', e); }

const $ = (id) => document.getElementById(id);
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _o = new THREE.Vector3(), _w = new THREE.Vector3();

export function createLearn({ camera, controls, pickables, reef, isTouch, getNight, clamp, onPause, rocks = [], onDiscover, onMiss }) {
  const keys = Object.keys(FACTS);
  let found; try { found = new Set(JSON.parse(localStorage.getItem('reef.found') || '[]')); } catch (e) { found = new Set(); }
  const save = () => { try { localStorage.setItem('reef.found', JSON.stringify([...found])); localStorage.setItem('reef.seen', JSON.stringify(seen)); } catch (e) { /* private mode */ } };
  // how many of its four stories each species has told you so far (meet it again, later, and it tells the next one)
  let seen; try { seen = JSON.parse(localStorage.getItem('reef.seen') || '{}'); } catch (e) { seen = {}; }
  const told = (k) => found.has(k) ? Math.min(4, Math.max(1, seen[k] || 1)) : 0, lastTold = {}, rot = {};
  const factsOf = (k) => 1 + (MORE[k] && MORE[k].facts ? Math.min(3, MORE[k].facts.length) : 0);
  const st = { focus: null, off: new THREE.Vector3(), until: 0, time: 0, captionUntil: 0, hover: null, hinted: false, k: 0, enterT: 9 };
  const orb = { theta: 0, phi: 0.35, dist: 2, min: 0.5, max: 8 };
  const hintEl = $('hint');
  const dots = $('dots'), newEl = $('new'), nameEl = $('name'), capEl = $('caption'), lookEl = $('look'), aimEl = $('aim'), guide = $('guide'), grid = $('grid');
  keys.forEach((k) => { const i = document.createElement('i'); i.dataset.k = k; dots.appendChild(i); });
  const count = () => { let n = 0; for (const k of keys) if (found.has(k)) n++; return n; }; // (saved progress may hold names from older versions; they are kept, just not counted)
  const refreshDots = () => { for (const i of dots.children) i.classList.toggle('on', found.has(i.dataset.k)); let nf = 0, tf = 0; for (const k of keys) { nf += Math.min(told(k), factsOf(k)); tf += factsOf(k); } $('guideCount').textContent = `${count()} of ${keys.length} found · ${nf} of ${tf} stories heard`; };
  refreshDots();
  dots.style.pointerEvents = 'auto'; dots.style.cursor = 'pointer'; dots.style.minHeight = '28px'; dots.style.alignItems = 'center';
  dots.addEventListener('click', () => openGuide(true));
  $('close').addEventListener('click', () => openGuide(false));

  // ---- picking: the creature nearest the finger within a generous circle on the screen (about a child's fingertip),
  // leaning toward things not yet found and toward animals over the coral behind them; never through solid rock
  const ray = new THREE.Raycaster(), cand = [];
  const blocked = (o, p) => {
    for (let i = 1; i <= 6; i++) { const f = 0.12 + 0.7 * i / 6, x = o.x + (p.x - o.x) * f, y = o.y + (p.y - o.y) * f, z = o.z + (p.z - o.z) * f;
      for (const e of rocks) { const ux = (x - e.x) / e.sx, uy = (y - e.y) / e.sy, uz = (z - e.z) / e.sz, l = Math.hypot(ux, uy, uz); if (l < 1.5 && l < rockRadius(e, ux, uy, uz) * 0.9) return true; } }
    return false;
  };
  function pickAt(nx, ny, maxD = 45, px = 0) {
    ray.setFromCamera(_v.set(nx * 2 - 1, ny * 2 - 1), camera);
    const slope = px ? px / ((innerHeight / 2) / Math.tan(camera.fov * Math.PI / 360)) : 0.03; // metres of slop per metre of distance
    const o = ray.ray.origin, dir = ray.ray.direction; cand.length = 0;
    for (const pk of pickables) {
      _d.subVectors(pk.p, o); const t = _d.dot(dir); if (t < 0.12 || t > maxD) continue;
      _w.copy(dir).multiplyScalar(t); const d = _d.sub(_w).length(); const tol = pk.r + slope * t; if (d > tol) continue;
      cand.push({ pk, s: d / tol + t * 0.02 + (found.has(pk.key) ? 0.25 : 0) + (pk.base ? 0.12 : 0) });
    }
    cand.sort((a, b) => a.s - b.s);
    for (let i = 0; i < cand.length && i < 5; i++) if (!blocked(o, cand[i].pk.p)) return cand[i].pk;
    return null;
  }
  function tap(nx, ny) {
    if (guide.classList.contains('open')) return;
    // while holding one: only its near neighbours can be picked, and with a tighter circle, so a tap on the water
    // lets go instead of grabbing some coral in the background
    const pk = st.focus ? pickAt(nx, ny, Math.max(4, orb.dist * 3.5), isTouch ? 24 : 14) : pickAt(nx, ny, 45, isTouch ? 46 : 26);
    if (pk && pk === st.focus) { audio.tick(); reef.onTap(pk.key, pk.p, pk); return; } // tapping the one you hold makes it react again, without starting the story over
    if (pk) focus(pk); else { const had = !!st.focus; release(true); if (had) audio.letGo(); else audio.bloop(); if (onMiss) onMiss(ray.ray, had); }
  }
  function focus(pk) {
    const f = FACTS[pk.key]; if (!f) return;
    st.enterT = st.focus ? 0.2 : 0; st.focus = pk; st.until = Infinity;
    // orbit start: keep the current bearing, pull back so the whole creature fits, a little above it
    _d.subVectors(camera.position, pk.p); const len = _d.length() || 1; if (len < 1e-3) _d.set(0, 0.3, 1);
    orb.theta = Math.atan2(_d.x, _d.z); orb.phi = THREE.MathUtils.clamp(Math.asin(_d.y / len), 0.15, 0.9);
    if (pk.fish) { // a fish seen from behind is a sliver: come round to whichever flank is nearer, a little ahead of it
      const f = pk.fish.f; let sx = f.z, sz = -f.x; if (sx * _d.x + sz * _d.z < 0) { sx = -sx; sz = -sz; }
      let da = Math.atan2(sx + f.x * 0.4, sz + f.z * 0.4) - orb.theta; da = Math.atan2(Math.sin(da), Math.cos(da)); orb.theta += da * 0.8; orb.phi = Math.min(orb.phi, 0.4); }
    const wide = camera.aspect < 1 ? 1.7 : 1; st.lift = pk.base ? pk.r * 0.6 : 0; // portrait needs more distance; corals are anchored at their base
    const fr = pk.fr || pk.r; // small fish are framed by their real size, so even a clownfish fills the view
    orb.dist = Math.max(0.65, fr * (fr > 1.5 ? 2.6 : 4.2) * wide); orb.min = Math.max(0.28, fr * 1.5); orb.max = Math.max(7, pk.r * 11) * wide;
    controls.st.suspend = true; controls.st.inspect = true; if (onPause) onPause(true);
    if (!st.hinted) { st.hinted = true; hintEl.textContent = isTouch ? 'Drag to look around it · pinch to zoom · tap the water to let it go' : 'Drag to look around it · scroll to zoom · click the water to let it go'; hintEl.classList.add('top'); hintEl.style.opacity = 0.6; setTimeout(() => { hintEl.style.opacity = 0; }, 7000); }
    const night = getNight() && f.night; const variant = night ? 'night' : null;
    const fresh = !found.has(pk.key);
    // which story: the first meeting tells the first; meeting it again later tells the next; after that they take turns
    const more = MORE[pk.key], total = factsOf(pk.key); let part = 0, newFact = false;
    if (!fresh && !variant && total > 1) { const have = Math.min(told(pk.key), total);
      if (have < total && st.time - (lastTold[pk.key] ?? -99) > 25) { part = have; seen[pk.key] = have + 1; newFact = true; lastTold[pk.key] = st.time; save(); }
      else { part = rot[pk.key] = ((rot[pk.key] ?? 0) + 1) % have; } }
    const extra = part > 0 ? more.facts[part - 1] : null;
    nameEl.textContent = f.name; capEl.innerHTML = extra ? `${extra.title}<small>${f.name} · story ${part + 1} of ${total}</small>` : `${f.hook}<small>${f.sci} · ${f.size}</small>`; nameEl.style.opacity = 1; capEl.style.opacity = 1;
    nameEl.classList.remove('rise', 'new'); void nameEl.offsetWidth; nameEl.classList.add(fresh ? 'new' : 'rise'); // the name arrives, rather than switching on
    if (fresh) {
      found.add(pk.key); seen[pk.key] = Math.max(1, seen[pk.key] || 0); lastTold[pk.key] = st.time; save(); refreshDots(); const n = count(), left = keys.length - n;
      const dot = dots.querySelector(`i[data-k="${pk.key}"]`); if (dot) { dot.classList.remove('pop'); void dot.offsetWidth; dot.classList.add('pop'); }
      const line = left === 0 ? 'You found every one!' : n % 10 === 0 ? `${n} found! ${left} more are hiding` : `New! ${n} of ${keys.length}`;
      newEl.textContent = line; newEl.classList.remove('show'); void newEl.offsetWidth; newEl.classList.add('show');
      setTimeout(() => audio.chime(n, n % 10 === 0 || left === 0), 220); if (onDiscover) onDiscover(pk, n, left);
    } else if (newFact) { refreshDots(); newEl.textContent = `A new story! ${part + 1} of ${total}`; newEl.classList.remove('show'); void newEl.offsetWidth; newEl.classList.add('show'); setTimeout(() => audio.chime(part + 3, false), 220); }
    else newEl.classList.remove('show');
    audio.ping(); st.lastFocus = st.time;
    if (pk.key === 'snappingShrimp') setTimeout(audio.snap, 300); if (pk.key === 'spinnerDolphin') setTimeout(audio.whistle, 300); if (pk.key === 'parrotfish') setTimeout(audio.crunch, 300); if (pk.key === 'spermWhale') for (let i = 0; i < 7; i++) setTimeout(audio.snap, 300 + i * 170); /* the whale's sonar clicks */
    (extra ? audio.say(pk.key, extra.text, String(part + 1)) : audio.say(pk.key, `${f.name}. ${variant ? f.night : f.fact}`, variant)).then((dur) => { if (st.focus === pk) { st.until = st.time + Math.max(4, dur) + 1.0; st.captionUntil = st.until + 1.5;
      // when the story ends: who to look for next
      const mt = more && more.meet; if ((fresh || newFact) && mt && FACTS[mt.key] && !found.has(mt.key)) { st.meetAt = st.time + Math.max(4, dur) + 0.4; st.meet = mt; } else st.meetAt = 0; } });
    reef.onTap(pk.key, pk.p, pk);
  }
  function release(stopVoice) {
    if (st.focus) { st.focus = null; controls.st.suspend = false; controls.st.inspect = false; if (onPause) onPause(false); }
    if (stopVoice) { audio.stop(); nameEl.style.opacity = 0; capEl.style.opacity = 0; newEl.classList.remove('show'); }
  }
  controls.st.onInput = () => { if (st.focus) { st.focus = null; controls.st.suspend = false; controls.st.inspect = false; if (onPause) onPause(false); st.captionUntil = st.time + 3; } };
  controls.st.onOrbit = (dx, dy) => { orb.theta -= dx * 0.006; orb.phi = THREE.MathUtils.clamp(orb.phi + dy * 0.006, -0.3, 1.35); };
  controls.st.onZoom = (f) => { orb.dist = THREE.MathUtils.clamp(orb.dist * f, orb.min, orb.max); };

  // ---- field guide
  let thumbR = null;
  function thumb(key) {
    const obj = THUMBS.get(key); const c = document.createElement('canvas'); c.width = c.height = 144; if (!obj) return c;
    if (!thumbR) { thumbR = new THREE.WebGLRenderer({ alpha: true, antialias: true }); thumbR.setSize(144, 144, false); thumbR.setClearColor(0, 0); thumbR.outputColorSpace = THREE.SRGBColorSpace; thumbR.toneMapping = THREE.ACESFilmicToneMapping; }
    const scene = new THREE.Scene(); scene.add(new THREE.HemisphereLight('#cfe9f5', '#2a4a66', 1.6)); const l = new THREE.DirectionalLight('#fff4dc', 2.4); l.position.set(2, 3, 2); scene.add(l);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05, side: THREE.DoubleSide });
    const m = obj.isBufferGeometry ? new THREE.Mesh(obj, mat) : obj.clone(); if (!obj.isBufferGeometry) m.traverse((n) => { if (n.isMesh) n.material = mat; });
    const box = new THREE.Box3().setFromObject(m), s = new THREE.Sphere(); box.getBoundingSphere(s); m.position.sub(s.center); scene.add(m);
    const cam = new THREE.PerspectiveCamera(32, 1, 0.01, 100); const d = s.radius * 3.3; cam.position.set(d * 0.8, d * 0.45, d * 0.75); cam.lookAt(0, 0, 0);
    thumbR.render(scene, cam); c.getContext('2d').drawImage(thumbR.domElement, 0, 0, 144, 144); return c;
  }
  // where each one lives: the guide is laid out as five places, not one long list
  const PLACES = [
    ['Coral garden', 'staghorn tableCoral brainCoral fireCoral seaFan leatherCoral anemone barrelSponge giantClam clownfish parrotfish butterflyfish moorishIdol emperorAngelfish powderBlueTang cleanerWrasse sergeantMajor chromis anthias bluestripeSnapper sweetlips napoleonWrasse bannerfish trumpetfish bumpheadParrotfish hawksbillTurtle seaKrait crownOfThorns blueSeaStar'],
    ['Sand and seagrass', 'seagrass halimeda mushroomCoral picassoTriggerfish eagleRay cuttlefish seaCucumber snappingShrimp greenTurtle dugong gardenEel hermitCrab seahorse flounder mantisShrimp dayOctopus blacktipReefShark pufferfish'],
    ['Small and hiding', 'coralline christmasTreeWorm lionfish giantMoray diademaUrchin nudibranch boxfish featherStar seaSquirt cleanerShrimp blenny porcelainCrab flatworm spanishDancer'],
    ['Out in the blue', 'reefManta spinnerDolphin fusilier bluefinTrevally barracuda whaleShark remora needlefish moonJelly tuna sardine sailfish tigerShark hammerheadShark spermWhale'],
    ['The wall and the wreck', 'theWall shipwreck glassfish batfish giantGrouper greyReefShark redtoothTrigger regalAngelfish clownTriggerfish'],
    ['The cave, the pinnacle and the cleaning station', 'theCave soldierfish whitetipReefShark nurseShark thePinnacle bigeyeTrevally giantTrevally titanTriggerfish scorpionfish cleaningStation'],
  ].map(([title, list]) => ({ title, keys: list.split(' ').filter((k) => FACTS[k]) }));
  { const placed = new Set(PLACES.flatMap((p) => p.keys)); for (const k of keys) if (!placed.has(k)) PLACES[0].keys.push(k); } // anything new lands in the garden
  const guideHint = $('guideHint'); let built = false, hintTimer = 0, cells = [];
  function openGuide(on) {
    const was = guide.classList.contains('open'); if (on === was) return;
    guide.classList.toggle('open', on); if (!on) { guide.classList.remove('card'); } controls.st.enabled = !on; guideHint.classList.remove('show'); if (on) audio.tick(); else if (was) audio.bloop();
    if (on && !built) { built = true; let i = 0;
      for (const pl of PLACES) { const h = document.createElement('h3'); h.textContent = pl.title; pl.count = document.createElement('small'); h.appendChild(pl.count); grid.appendChild(h); const shelf = document.createElement('div'); shelf.className = 'shelf'; grid.appendChild(shelf);
        for (const k of pl.keys) { const cell = document.createElement('div'); cell.className = 'sp'; cell.dataset.k = k; cell.style.setProperty('--i', Math.min(i++, 30)); cell.setAttribute('role', 'button'); cell.appendChild(thumb(k)); const n = document.createElement('div'); cell.appendChild(n); cell.addEventListener('click', () => fromGuide(k, cell)); shelf.appendChild(cell); cells.push(cell); } } }
    if (on) { for (const cell of cells) { const k = cell.dataset.k, f = found.has(k); cell.classList.toggle('on', f); cell.lastChild.textContent = f ? FACTS[k].name : '?'; cell.setAttribute('aria-label', f ? FACTS[k].name : 'Not found yet'); }
      for (const pl of PLACES) pl.count.textContent = `${pl.keys.filter((k) => found.has(k)).length} of ${pl.keys.length}`; guide.scrollTop = 0; }
  }
  // a found one: back to the water to see it again and hear its story. A silhouette: a clue to where it lives.
  function fromGuide(k, cell) {
    const f = FACTS[k]; const pk = pickables.find((p) => p.key === k && p.p.y < 0) || pickables.find((p) => p.key === k);
    if (found.has(k)) { openCard(k, pk); return; }
    audio.bloop(); if (cell) { cell.classList.remove('nope'); void cell.offsetWidth; cell.classList.add('nope'); }
    guideHint.textContent = `Not found yet. A clue: ${f.where}.`; guideHint.classList.add('show'); clearTimeout(hintTimer); hintTimer = setTimeout(() => guideHint.classList.remove('show'), 4500);
  }

  // ---- a page of the journal: everything this animal has told you so far, and what is still to hear
  const card = $('card'), esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  function openCard(k, pk) {
    const f = FACTS[k], m = MORE[k] || {}, have = told(k), total = factsOf(k); audio.tick();
    const stories = [{ title: f.hook, text: f.fact, v: null }].concat((m.facts || []).slice(0, 3).map((x, i) => ({ title: x.title, text: x.text, v: String(i + 2) })));
    const row = (a, b) => b ? `<div class="row"><span>${a}</span><p>${esc(b)}</p></div>` : '';
    const mt = m.meet && FACTS[m.meet.key] ? m.meet : null;
    card.innerHTML = `<button class="back" aria-label="Back to the field guide">‹ Field guide</button><div class="head"><div class="pic"></div><div><h2>${esc(f.name)}</h2><i>${esc(f.sci)} · ${esc(f.size)}</i><em>${have} of ${total} stories heard</em></div></div>`
      + stories.map((s, i) => i < have ? `<div class="fact" data-i="${i}" role="button"><b>${esc(s.title)}</b><p>${esc(s.text)}</p></div>` : `<div class="fact lock"><b>Story ${i + 1}</b><p>Meet it again in the water to hear this one.</p></div>`).join('')
      + `<div class="rows">${row('Eats', m.eats)}${row('Eaten by', m.eatenBy)}${row('In India', m.india)}${row('How it is doing', m.status)}</div>`
      + (mt ? `<div class="next"><span>Look for next</span><p>${found.has(mt.key) ? esc(FACTS[mt.key].name) + '. ' : ''}${esc(mt.why)}</p></div>` : '')
      + (pk ? '<button class="go">Go to it</button>' : '');
    card.querySelector('.pic').appendChild(thumb(k));
    card.querySelector('.back').addEventListener('click', () => { audio.stop(); guide.classList.remove('card'); audio.bloop(); });
    const go = card.querySelector('.go'); if (go) go.addEventListener('click', () => { audio.stop(); guide.classList.remove('card'); openGuide(false); focus(pk); });
    card.querySelectorAll('.fact[data-i]').forEach((el) => el.addEventListener('click', () => { const s = stories[+el.dataset.i]; card.querySelectorAll('.fact').forEach((x) => x.classList.remove('say')); el.classList.add('say'); audio.say(k, s.v ? s.text : `${f.name}. ${s.text}`, s.v); }));
    guide.classList.add('card'); guide.scrollTop = 0;
  }

  // ---- per frame: camera glide, hover name, timeouts
  function update(dt) {
    st.time += dt; st.k += ((st.focus ? 1 : 0) - st.k) * (1 - Math.exp(-dt * (st.focus ? 3.2 : 4.5))); if (st.k < 0.001 && !st.focus) st.k = 0;
    if (st.focus) {
      const pk = st.focus; const cp = Math.cos(orb.phi);
      _w.copy(pk.p); _w.y += st.lift || 0;
      _o.set(Math.sin(orb.theta) * cp, Math.sin(orb.phi), Math.cos(orb.theta) * cp).multiplyScalar(orb.dist).add(_w);
      st.enterT += dt; const e = Math.min(1, st.enterT / 0.55), ramp = e * e * (3 - 2 * e); // ease in: the glide starts gently, then settles
      camera.position.lerp(_o, 1 - Math.exp(-dt * 5 * ramp)); if (clamp) clamp(camera.position);
      _d.subVectors(_w, camera.position); const yaw = Math.atan2(-_d.x, -_d.z), pitch = Math.atan2(_d.y, Math.hypot(_d.x, _d.z));
      const k = 1 - Math.exp(-dt * 7 * (0.25 + 0.75 * ramp)); let dy = yaw - controls.st.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      controls.setLook(controls.st.yaw + dy * k, controls.st.pitch + (pitch - controls.st.pitch) * k);
    }
    if (st.meetAt && st.time > st.meetAt) { st.meetAt = 0; api.want = st.meet.key; hintEl.textContent = st.meet.why; hintEl.classList.add('top'); hintEl.style.opacity = 0.85; clearTimeout(st.meetTimer); st.meetTimer = setTimeout(() => { hintEl.style.opacity = 0; }, 11000); }
    if (api.want && found.has(api.want)) api.want = null;
    if (!st.focus && st.time > st.captionUntil && nameEl.style.opacity !== '0') { nameEl.style.opacity = 0; capEl.style.opacity = 0; newEl.classList.remove('show'); }
    if (!isTouch && !st.focus && controls.st.enabled) {
      const pk = pickAt(0.5, 0.5, 30); const nm = pk ? FACTS[pk.key]?.name : '';
      if (nm !== st.hover) { st.hover = nm; lookEl.textContent = nm || ''; lookEl.style.opacity = nm ? 0.85 : 0; aimEl.style.opacity = nm ? 0.9 : 0; }
    } else if (st.hover) { st.hover = ''; lookEl.style.opacity = 0; aimEl.style.opacity = 0; }
  }
  addEventListener('keydown', (e) => { if (e.code === 'KeyG') openGuide(!guide.classList.contains('open')); if (e.code === 'Escape') { openGuide(false); if (st.focus) audio.letGo(); release(true); } });
  const api = { tap, update, openGuide, found, focus, release, st, pickAt, keys, want: null, seen };
  return api;
}
