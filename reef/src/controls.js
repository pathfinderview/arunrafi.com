// Swim controls. Desktop: pointer lock look (drag fallback), WASD, Q/E, Shift. Touch: one finger looks, and a finger
// held down swims the way you are looking (a second finger goes faster). The view keeps a little momentum after a
// flick, the body leans gently into turns, and speed builds and fades like something moving through water.
// Short taps are reported for picking; every touch-down is reported at once so the page can answer in the same frame.
import * as THREE from 'three';

export function createControls(camera, canvas, o = {}) {
  const st = { yaw: o.yaw || 0, pitch: o.pitch || 0, ty: o.yaw || 0, tp: o.pitch || 0, roll: 0, locked: false, speed: 0, thrust: 0, onTap: null, onDown: null, onLook: null, onInput: null, onOrbit: null, onZoom: null, enabled: false, suspend: false, inspect: false };
  const vel = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), want = new THREE.Vector3();
  const k = { w: 0, s: 0, a: 0, d: 0, q: 0, e: 0, sh: 0 };
  let drag = null, moved = 0, lookSens = 0.0022;
  const PITCH = 1.45;
  const calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const look = (dx, dy) => { if (st.inspect) { if ((dx || dy) && st.onOrbit) st.onOrbit(dx, dy); return; } if ((dx || dy) && st.onInput) st.onInput(); st.ty -= dx * lookSens; st.tp = Math.max(-PITCH, Math.min(PITCH, st.tp - dy * lookSens)); if (st.onLook) st.onLook(); };

  // mouse
  canvas.addEventListener('mousedown', (e) => { if (!st.enabled) return; drag = { x: e.clientX, y: e.clientY, t: performance.now() }; moved = 0; if (st.onDown && !st.locked) st.onDown(e.clientX, e.clientY); });
  window.addEventListener('mousemove', (e) => {
    if (!st.enabled) return;
    if (st.locked) { look(e.movementX, e.movementY); return; }
    if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; moved += Math.abs(dx) + Math.abs(dy); look(dx, dy); drag.x = e.clientX; drag.y = e.clientY; }
  });
  window.addEventListener('mouseup', (e) => {
    if (!st.enabled || !drag) { drag = null; return; }
    const quick = performance.now() - drag.t < 350 && moved < 8; drag = null;
    if (quick) {
      if (st.locked) { st.onTap && st.onTap(0.5, 0.5, true); }
      else if (o.pointerLock && canvas.requestPointerLock && !o.isTouch) { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => 0); st.onTap && st.onTap(e.clientX / innerWidth, 1 - e.clientY / innerHeight, false); }
      else st.onTap && st.onTap(e.clientX / innerWidth, 1 - e.clientY / innerHeight, false);
    }
  });
  document.addEventListener('pointerlockchange', () => { st.locked = document.pointerLockElement === canvas; if (!st.locked) release(); });
  const release = () => { k.w = k.s = k.a = k.d = k.q = k.e = k.sh = 0; };
  const key = (e, v) => {
    if (!st.enabled) return;
    const c = e.code;
    if (c === 'KeyW' || c === 'ArrowUp') k.w = v; else if (c === 'KeyS' || c === 'ArrowDown') k.s = v; else if (c === 'KeyA' || c === 'ArrowLeft') k.a = v; else if (c === 'KeyD' || c === 'ArrowRight') k.d = v;
    else if (c === 'KeyQ') k.q = v; else if (c === 'KeyE' || c === 'Space') k.e = v; else if (c === 'ShiftLeft' || c === 'ShiftRight') k.sh = v; else return;
    if (v && st.onInput) st.onInput();
    if (e.target === document.body) e.preventDefault();
  };
  window.addEventListener('keydown', (e) => key(e, 1)); window.addEventListener('keyup', (e) => key(e, 0));
  canvas.addEventListener('wheel', (e) => { if (st.enabled && st.inspect && st.onZoom) { e.preventDefault(); st.onZoom(Math.exp(e.deltaY * 0.0012)); } }, { passive: false });

  // touch: one finger (tracked by its identifier, so a second finger or a resting palm never makes the view jump)
  const T = { id: null, x: 0, y: 0, x0: 0, y0: 0, t0: 0, far: 0, path: 0, multi: false, lastMove: 0, vx: 0, vy: 0, n: 0 };
  const glide = { vx: 0, vy: 0 }; // look momentum after a flick, in pixels per second
  let pinch0 = 0, lookRate = 0;
  const TAP_MS = 450, TAP_PX = 16; // a small child's tap is slower and sloppier than a grown-up's
  const find = (list, id) => { for (let i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i]; return null; };
  const tDist = (e) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  const begin = (t, fresh) => { T.id = t.identifier; T.x = T.x0 = t.clientX; T.y = T.y0 = t.clientY; T.t0 = performance.now(); T.far = fresh ? 0 : 1e3; T.path = 0; T.multi = !fresh; T.vx = T.vy = 0; T.lastMove = T.t0; };
  const resetTouch = () => { T.id = null; T.n = 0; pinch0 = 0; };
  canvas.addEventListener('touchstart', (e) => {
    e.preventDefault(); if (!st.enabled) return;
    T.n = e.touches.length; glide.vx = glide.vy = 0;
    if (T.id === null || !find(e.touches, T.id)) { const t = e.changedTouches[0]; begin(t, e.touches.length === 1); if (st.onDown) st.onDown(t.clientX, t.clientY); }
    else T.multi = true;
    pinch0 = e.touches.length > 1 ? tDist(e) : 0;
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault(); if (!st.enabled || T.id === null) return;
    T.n = e.touches.length;
    if (e.touches.length > 1 && st.inspect) { const d = tDist(e); if (pinch0 && st.onZoom && d > 1) st.onZoom(pinch0 / d); pinch0 = d; T.multi = true; const p = find(e.touches, T.id); if (p) { T.x = p.clientX; T.y = p.clientY; } return; }
    const t = find(e.touches, T.id); if (!t) return;
    const dx = t.clientX - T.x, dy = t.clientY - T.y, now = performance.now(), dtm = Math.max(4, now - T.lastMove) / 1000;
    T.x = t.clientX; T.y = t.clientY; T.lastMove = now; T.path += Math.abs(dx) + Math.abs(dy); T.far = Math.max(T.far, Math.hypot(T.x - T.x0, T.y - T.y0));
    if (T.far < 5 && !st.inspect) return; // a finger that has barely moved is a tap or a hold, not a look
    T.vx += (dx * 1.6 / dtm - T.vx) * 0.45; T.vy += (dy * 1.6 / dtm - T.vy) * 0.45;
    look(dx * 1.6, dy * 1.6);
  }, { passive: false });
  const tEnd = (e) => {
    e.preventDefault(); T.n = e.touches.length;
    if (T.id === null) return;
    if (!st.enabled) { resetTouch(); return; }
    if (!find(e.touches, T.id)) { // the looking finger lifted
      const now = performance.now(), quick = e.type === 'touchend' && !T.multi && now - T.t0 < TAP_MS && T.far < TAP_PX;
      if (quick && st.onTap) st.onTap(T.x0 / innerWidth, 1 - T.y0 / innerHeight, false);
      else if (now - T.lastMove < 70 && !calm) { const m = Math.hypot(T.vx, T.vy) * 0.6, c = (m > 1300 ? 1300 / m : 1) * 0.6; if (m > 120) { glide.vx = T.vx * c; glide.vy = T.vy * c; } } // a short coast, capped: enough to feel like water, never enough to spin the room
      if (e.touches.length) begin(e.touches[0], false); else resetTouch();
    }
    pinch0 = e.touches.length > 1 ? tDist(e) : 0;
  };
  canvas.addEventListener('touchend', tEnd, { passive: false }); canvas.addEventListener('touchcancel', tEnd, { passive: false });
  window.addEventListener('blur', () => { release(); resetTouch(); drag = null; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { release(); resetTouch(); drag = null; glide.vx = glide.vy = 0; } });

  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  function update(dt) {
    // look momentum: the view (or the orbit, while inspecting) coasts a little after a flick
    if (T.id === null && (glide.vx || glide.vy)) { look(glide.vx * dt, glide.vy * dt); const f = Math.exp(-dt * 7); glide.vx *= f; glide.vy *= f; if (Math.hypot(glide.vx, glide.vy) < 12) glide.vx = glide.vy = 0; }
    const yaw0 = st.yaw;
    if (st.suspend) { st.ty = st.yaw; st.tp = st.pitch; } else { const k = 1 - Math.exp(-dt * 14); st.yaw += (st.ty - st.yaw) * k; st.pitch += (st.tp - st.pitch) * k; }
    // lean into the turn like a swimmer banking, never more than about four degrees
    const yawRate = dt > 0 && !st.suspend ? (st.yaw - yaw0) / dt : 0, lean = calm ? 0 : Math.max(-0.075, Math.min(0.075, yawRate * 0.05)) * Math.min(1, 0.25 + st.speed / 3);
    st.roll += (lean - st.roll) * (1 - Math.exp(-dt * 3.5));
    lookRate += (Math.abs(yawRate) - lookRate) * (1 - Math.exp(-dt * 6));
    euler.set(st.pitch, st.yaw, st.roll); camera.quaternion.setFromEuler(euler);
    fwd.set(0, 0, -1).applyQuaternion(camera.quaternion); right.set(1, 0, 0).applyQuaternion(camera.quaternion); right.y = 0; right.normalize();
    want.set(0, 0, 0);
    const held = T.id !== null && !st.inspect && (performance.now() - T.t0 > 200 || T.far > TAP_PX);
    if (held && st.onInput) st.onInput();
    if (st.suspend) { vel.set(0, 0, 0); st.speed = 0; st.thrust = 0; return; }
    // a held finger swims; sweeping the view around eases off the kick, so you can look without lurching forward
    const push = held ? Math.max(0.15, 1 - lookRate / 2.2) : 0;
    st.thrust += (push - st.thrust) * (1 - Math.exp(-dt * (push > st.thrust ? 3.2 : 5)));
    want.addScaledVector(fwd, k.w - k.s + st.thrust).addScaledVector(right, k.d - k.a).addScaledVector(up, k.e - k.q);
    const maxV = (o.speed || 5.5) * (k.sh ? 2.4 : held && T.n > 1 ? 1.6 : 1); // a second finger (or a resting palm) is a gentle boost, not a rocket
    const wl = want.length();
    if (wl > 0.02) { want.multiplyScalar(maxV * Math.min(1, wl) / wl); vel.lerp(want, 1 - Math.exp(-dt * 2.2)); }
    else vel.multiplyScalar(Math.exp(-dt * 1.15));
    if (o.soft) o.soft(camera.position, vel, dt, wl > 0.02);
    camera.position.addScaledVector(vel, dt);
    if (o.clamp) o.clamp(camera.position, vel);
    st.speed = vel.length();
  }
  return { st, update, k, vel, setLook: (yaw, pitch) => { st.yaw = st.ty = yaw; st.pitch = st.tp = pitch; } };
}
