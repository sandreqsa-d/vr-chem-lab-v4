// Module 3: guided HCl + NaOH neutralization, on a virtual bench (VR) or on your real desk (AR).
// Everything lives in "table space": the desk surface is y = 0 and the beaker starts at the origin.
import * as THREE from '../vendor/three.module.min.js';
import { panel, button, place, mesh, canvasMesh, EYE } from './ui.js';
import { pH, indicatorColor, nature, ACID_ML, DOSES_ML, OVERSHOOT_ML } from './chem.js';
import { hands } from './hands.js';
import { bottleModel, beakerModel } from './models.js';

const BEAKER_H = 0.34, CAPACITY = 120, POUR_S = 1.8;
const VR_TABLE = new THREE.Vector3(0, 0.95, -1.5);
export const AR_SCALE = 0.45;      // beaker is about 15 cm tall on a real desk
const CARRY = 0.45;                // height (table units) of the plane the hand moves on in AR
const LIFT = 0.25;                 // how far a held object rises above where it stands
const SNAP = 0.26, UNSNAP = 0.36;  // a held bottle jumps into pouring position this close to the beaker
const HOLD_PRESS = 0.4;            // seconds a pinch must rest on a button (no accidental presses)
const STEADY = { pitch: -0.66, table: new THREE.Vector3(0, 0, -0.52) };   // handheld layout

const invisible = (w, h, d) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
  new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));

/** A grabbable object. restY = origin height when standing, mid = centre above the origin. */
function item(name, restY, mid, x, hit, onSelect) {
  const g = new THREE.Group();
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.14, 16),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.3, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  hit.position.y = mid; g.add(hit);
  Object.assign(hit.userData, { id: name, onSelect });
  g.userData = { name, restY, mid, home: new THREE.Vector3(x, restY, 0), hit, shadow };
  g.position.copy(g.userData.home);
  return g;
}

function bottle(name, formula, word, color, x, onSelect) {
  const g = item(name, 0.11, 0, x, invisible(0.28, 0.46, 0.22), onSelect);
  g.add(bottleModel(color, formula, word));
  return g;
}

export function createExperiment(vr, onEnd) {
  const group = new THREE.Group();       // experiment root (world space)
  const table = new THREE.Group();       // desk surface + everything on it
  group.add(table);

  const bench = new THREE.Group();       // virtual bench, hidden on a real desk
  bench.add(mesh(new THREE.BoxGeometry(1.8, 0.08, 0.5), '#c9d1e0', 0, -0.04, -0.05));
  for (const x of [-0.82, 0.82]) bench.add(mesh(new THREE.BoxGeometry(0.08, 0.87, 0.4), '#59627c', x, -0.515, -0.05));
  table.add(bench);

  const beaker = item('beaker', 0, 0.2, 0, invisible(0.34, 0.42, 0.3), () => pour());
  const { group: glassware, liquid } = beakerModel(BEAKER_H, 0.15, CAPACITY);
  beaker.add(glassware);

  const acid = bottle('acid', 'HCl', 'ACID', '#e8434f', -0.43, () => pick(acid));
  const base = bottle('base', 'NaOH', 'BASE', '#3f6fe8', 0.43, () => pick(base));
  const items = [beaker, acid, base];
  const stream = mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), '#dfefff'); stream.visible = false;
  const flat = (inner, outer, color) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 32),
      new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.visible = false; return m;
  };
  const halo = flat(0.15, 0.19, '#ffd23f'), charge = flat(0.18, 0.23, '#4dff88');
  table.add(...items, ...items.map(i => i.userData.shadow), stream, halo, charge);

  // ---- panels and buttons ---------------------------------------------------
  const info = panel(1.85, 0.62);
  const status = panel(0.62, 0.3, '#9fe8ff');
  const meter = canvasMesh(0.62, 0.72);
  const main = button('main', '', 0.62, 0.17, () => mainAction());
  const second = button('second', '', 0.62, 0.17, () => secondAction(), '#ffffff');
  const restart = button('restart', 'Restart', 0.46, 0.14, () => reset(), '#ffffff');
  const handsBtn = button('hands', '', 0.5, 0.15, () => toggleHands(), '#ffffff');
  const move = button('move', 'Move table', 0.46, 0.14, () => startPlacing(), '#ffffff');
  const quit = button('quit', 'Exit', 0.4, 0.14, () => { reset(); onEnd('Session ended.'); }, '#ffffff');
  const guesses = ['Red', 'Green', 'Purple'].map((colour, i) => button(`guess${i}`, colour, 0.46, 0.17,
    () => { if (s.phase === 'predict') { s.guess = i; s.phase = 'pickAcid'; render(); } },
    ['#e8434f', '#2fbf55', '#7a3fc4'][i], '#ffffff'));

  // hand skeleton (one draw call) + pinch cursor
  const joints = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshBasicMaterial({ color: '#9fe8ff', depthTest: false, transparent: true, opacity: 0.8 }), 21);
  joints.renderOrder = 900; joints.frustumCulled = false; joints.visible = false;
  const cursor = new THREE.Mesh(new THREE.TorusGeometry(1, 0.2, 6, 18),
    new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true }));
  cursor.renderOrder = 901; cursor.visible = false;
  // bones between the joints, so the tracked hand is easy to see
  const BONES = [0,1, 1,2, 2,3, 3,4, 0,5, 5,6, 6,7, 7,8, 5,9, 9,10, 10,11, 11,12, 9,13, 13,14, 14,15, 15,16, 13,17, 17,18, 18,19, 19,20, 0,17];
  const bones = new THREE.LineSegments(new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true }));
  bones.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BONES.length * 3), 3));
  bones.renderOrder = 899; bones.frustumCulled = false; bones.visible = false;
  const spots = Array.from({ length: 21 }, () => new THREE.Vector3());
  group.add(joints, cursor, bones);

  let mode = 'vr', deskY = -0.45;
  const place_ = { on: false, still: 0, last: new THREE.Vector3(), valid: false, left: 0 };
  let touching = null;                   // finger currently on an object (handheld)
  const s = {};

  function buttonsToWorld() {
    [info, status, meter, main, second, restart, handsBtn, move, quit, ...guesses].forEach(o => o.scale.setScalar(1));
  }

  /** 'vr': virtual bench with panels around it. 'ar': real desk, readouts locked to the view.
      steady (handheld): the setup stays fixed on screen, so no placing and no drifting. */
  function setMode(next, heightAboveDesk = 0.45, steady = false) {
    mode = next; buttonsToWorld();
    vr.state.steady = mode === 'ar' && steady ? STEADY.pitch : null;
    bench.visible = mode === 'vr';
    items.forEach(i => i.userData.shadow.visible = mode === 'ar');
    move.visible = quit.visible = mode === 'ar';
    handsBtn.visible = mode === 'vr';
    if (mode === 'vr') {
      place_.on = false;
      table.visible = true; table.position.copy(VR_TABLE); table.scale.setScalar(1); table.rotation.set(0, 0, 0);
      place(info, 0, 2.15, -1.9, group);
      place(status, -0.83, 1.29, -1.55, group);
      place(meter, 0.87, 1.43, -1.55, group);
      place(main, 0, 1.745, -1.8, group);
      place(second, 0.34, 1.745, -1.8, group);
      place(restart, -0.83, 1.05, -1.4, group);
      place(handsBtn, -0.83, 1.54, -1.55, group);
      guesses.forEach((g, i) => place(g, (i - 1) * 0.49, 1.745, -1.8, group));
    } else {
      deskY = EYE.y - heightAboveDesk;
      table.scale.setScalar(AR_SCALE);
      for (const o of [info, status, meter]) { vr.head.add(o); o.rotation.set(0, 0, 0); }
      for (const o of [main, second, restart, move, quit, ...guesses]) { table.add(o); o.rotation.set(-0.85, 0, 0); }
      guesses.forEach((g, i) => g.position.set((i - 1) * 0.5, 0.07, 0.42));
      // buttons stand along the front edge, so they stay inside the camera's view of the desk
      main.position.set(0, 0.07, 0.42); second.position.set(0.34, 0.07, 0.42);
      restart.position.set(-0.6, 0.07, 0.42); move.position.set(-0.6, 0.07, 0.42); quit.position.set(0.6, 0.07, 0.42);
    }
    reset();
    if (mode !== 'ar') return;
    if (vr.state.steady == null) return startPlacing();
    place_.on = false; table.visible = true; table.rotation.set(0, 0, 0);
    table.position.set(STEADY.table.x, deskY, STEADY.table.z);
    render();
  }

  /** Keep the view-locked readouts inside whatever part of the screen is visible. */
  function layoutHud() {
    const eyeAspect = (vr.state.stereo ? innerWidth / 2 : innerWidth) / innerHeight;
    const hh = Math.tan(THREE.MathUtils.degToRad(vr.viewFov() / 2)) * (vr.state.stereo ? 0.74 : 0.97);
    const hw = hh * eyeAspect;
    const fit = (o, w, h, x, y) => { o.scale.setScalar(Math.min(w / o.geometry.parameters.width, h / o.geometry.parameters.height)); o.position.set(x, y, -1); };
    fit(info, hw * 1.5, hh * 0.42, 0, hh * 0.8);
    fit(meter, hw * 0.46, hh * 0.78, hw * 0.74, -hh * 0.1);
    fit(status, hw * 0.42, hh * 0.32, -hw * 0.76, hh * 0.16);
  }

  // ---- state ----------------------------------------------------------------
  function reset() {
    Object.assign(s, { phase: 'ready', acidMl: 0, baseMl: 0, dose: 0, held: null, byHand: false,
      pouring: null, armed: true, wasPinch: false, history: [], hover: 0, guess: null,
      input: null, offset: new THREE.Vector3(), snapped: false, press: null, pressed: 0 });
    for (const i of items) { i.position.copy(i.userData.home); i.rotation.set(0, 0, 0); i.userData.falling = false; }
    stream.visible = false; charge.visible = halo.visible = false; touching = null; setLiquid(); drawMeter(); render();
  }

  function startPlacing() {
    reset(); Object.assign(place_, { on: true, still: 0, valid: false }); table.visible = false;
    vr.gaze.grace = 0.8; render();
  }
  function confirmPlace() {
    if (!place_.on || !place_.valid) return;
    place_.on = false; vr.gaze.grace = 1.2; s.wasPinch = true;   // the placing pinch must not also grab
    render();
  }

  const volume = () => s.acidMl + s.baseMl;
  function setLiquid() {
    const h = volume() / CAPACITY * BEAKER_H;
    liquid.visible = h > 0.001;
    liquid.scale.y = Math.max(h, 0.001); liquid.position.y = h / 2 + 0.004;
    liquid.material.color.set(indicatorColor(pH(s.acidMl, s.baseMl)));
  }

  function drawMeter() {
    const { canvas: c, g, tex } = meter.userData, v = pH(s.acidMl, s.baseMl), empty = volume() === 0;
    g.fillStyle = '#080d1c'; g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = '#9fe8ff'; g.lineWidth = 6; g.strokeRect(3, 3, c.width - 6, c.height - 6);
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff';
    g.font = '800 62px system-ui'; g.fillText(empty ? 'pH  —' : `pH ${v.toFixed(1)}`, c.width / 2, 74);
    g.font = '800 30px system-ui'; g.fillStyle = empty ? '#fff' : indicatorColor(v);
    if (!empty) g.fillRect(24, 88, c.width - 48, 42);
    g.fillStyle = !empty && v > 4.5 && v < 8 ? '#000' : '#fff';
    g.fillText(empty ? 'beaker empty' : nature(v), c.width / 2, 119);
    const left = 16, w = (c.width - 32) / 15;
    for (let i = 0; i <= 14; i++) { g.fillStyle = indicatorColor(i); g.fillRect(left + i * w, 142, w, 20); }
    g.fillStyle = '#fff'; g.font = '700 20px system-ui';
    for (const i of [0, 7, 14]) g.fillText(i, left + (i + 0.5) * w, 186);
    if (!empty) g.fillRect(left + (v + 0.5) * w - 3, 136, 6, 32);
    // titration curve: pH against mL of base added
    const x0 = 38, y0 = c.height - 32, gw = c.width - 56, gh = y0 - 200;
    g.strokeStyle = '#6b7aa8'; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, y0 - gh); g.lineTo(x0, y0); g.lineTo(x0 + gw, y0); g.stroke();
    g.fillText('7', 22, y0 - gh / 2 + 7); g.fillText('base added (mL)', c.width / 2, c.height - 9);
    g.strokeStyle = '#ffd23f'; g.lineWidth = 4; g.beginPath();
    s.history.forEach(([ml, p], i) => { const x = x0 + ml / 55 * gw, y = y0 - p / 14 * gh; i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.stroke(); g.fillStyle = '#ffd23f';
    for (const [ml, p] of s.history) { g.beginPath(); g.arc(x0 + ml / 55 * gw, y0 - p / 14 * gh, 6, 0, 7); g.fill(); }
    tex.needsUpdate = true;
  }

  const handsOn = () => hands.status === 'on';
  const how = (other, handText) => handsOn() ? handText : vr.state.gazeOn ? `Look at ${other}` : `Tap ${other}`;
  const btn = (b, label) => { b.visible = !!label; if (label) b.userData.setLabel(label); };

  function render() {
    const v = pH(s.acidMl, s.baseMl).toFixed(1);
    const over = 'Pinch it and hold it above the beaker';
    const direct = handsOn() || !vr.state.gazeOn;
    const grabIt = vr.state.gazeOn ? 'Pinch' : handsOn() ? 'Drag or pinch' : 'Drag';
    const guessed = s.guess == null ? '' : s.guess === 1 ? 'You predicted GREEN: correct!' : `You predicted ${['RED', '', 'PURPLE'][s.guess]}. Neutral is GREEN.`;
    const T = {
      ready: ['Mission: neutralize an acid',
        'You have 50 mL of hydrochloric acid, a bottle of sodium hydroxide and universal indicator in the beaker.\n' +
        (direct ? `${grabIt} to move things. ${vr.state.gazeOn ? 'Open your hand' : 'Release'} to let go.` : 'Look at a button to press it.')],
      predict: ['First, predict', 'When the acid is exactly neutralized, what colour will the beaker be?'],
      pickAcid: ['Step 1 of 3: take the ACID', direct ? `${grabIt} the red HCl bottle.` : how('the red bottle', '')],
      pourAcid: ['Step 2 of 3: pour 50 mL', direct ? 'Bring it close to the beaker and keep holding. It pours by itself.' : how('the beaker', '')],
      pickBase: ['Step 3 of 3: add the BASE', `pH is ${v}: strongly acidic. ` + (direct ? `${grabIt} the blue NaOH bottle.` : how('the blue bottle', ''))],
      pourBase: [`Add base: dose ${s.dose + 1} of ${DOSES_ML.length} (${DOSES_ML[s.dose]} mL)`,
        (s.dose ? `pH is now ${v}. ` : '') + (direct
          ? (s.dose ? 'Move away, then bring it back to the beaker.' : 'Bring it close to the beaker.')
          : how(s.dose ? 'the beaker again' : 'the beaker', ''))],
      neutral: ['Neutral! pH 7.0', 'H⁺ and OH⁻ joined into water. Salt is left dissolved.\nTry 1 mL more, or press Finish.'],
      over: [`One extra mL: pH ${v}`, 'Near the neutral point, a tiny amount changes pH a lot. Press Finish.'],
      takeaway: ['Results: pH 1.0 → 7.0', `${guessed}\nHCl + NaOH → NaCl + H₂O\nAn antacid does this to stomach acid. Dose matters: too much base overshoots.`]
    };
    if (place_.on) info.userData.set('Place the lab on your desk', !place_.valid ? 'Look down at a clear spot.'
      : place_.left > 0 ? `Pinch now, or hold still: ${place_.left}` : 'Look where you want it. Pinch, or hold still.');
    else info.userData.set(...T[s.phase]);

    const done = s.phase === 'neutral' || s.phase === 'over';
    btn(main, place_.on ? null : s.phase === 'ready' ? 'Begin' : done ? 'Finish experiment' : s.phase === 'takeaway' ? 'Run it again' : null);
    btn(second, !place_.on && s.phase === 'takeaway' ? 'End session' : null);
    main.position.x = second.visible ? -0.34 : 0;
    guesses.forEach(g => g.visible = !place_.on && s.phase === 'predict');
    restart.visible = !place_.on && !['ready', 'predict', 'takeaway'].includes(s.phase);
    move.visible = mode === 'ar' && vr.state.steady == null && !place_.on && s.phase === 'ready';
    quit.visible = mode === 'ar' && !place_.on && !['predict', 'takeaway'].includes(s.phase);

    // While a hand is visible, only pinching moves objects (no accidental gaze pick-ups).
    const free = !s.pouring && !place_.on && !hands.present;
    const picking = s.phase === 'pickAcid' || s.phase === 'pickBase';
    acid.userData.hit.userData.disabled = base.userData.hit.userData.disabled = !(free && picking);
    beaker.userData.hit.userData.disabled = !(free && s.held && !s.byHand && ['pourAcid', 'pourBase', 'neutral'].includes(s.phase));

    handsBtn.userData.setLabel({ off: 'Hands: off', loading: 'Hands: loading…', on: 'Hands: on', unavailable: 'Hands: retry' }[hands.status]);
    status.userData.set('', hands.status === 'on'
        ? (!hands.present ? 'Show your hand' : hands.pinch ? (s.held ? 'GRABBING' : 'PINCH') : 'OPEN') + '\nPinch: grab · Open: let go'
      : hands.status === 'loading' ? 'Loading hand tracking…'
      : hands.status === 'unavailable' ? 'No hand tracking.\nLook or touch instead.' : vr.state.gazeOn ? 'Gaze controls active' : 'Touch controls active');
  }

  function mainAction() {
    if (s.phase === 'ready') { s.phase = 'predict'; vr.gaze.grace = 0.8; render(); }
    else if (s.phase === 'takeaway') reset();
    else { putDown(); s.phase = 'takeaway'; render(); }
  }
  function secondAction() { reset(); onEnd('Experiment complete. Nice work!'); }
  function toggleHands() {
    if (hands.status === 'on' || hands.status === 'loading') hands.stop(); else hands.start();
    render();
  }

  // ---- gaze / tap actions ---------------------------------------------------
  function pick(b) {
    const want = s.phase === 'pickAcid' ? acid : s.phase === 'pickBase' ? base : null;
    if (!want || s.pouring || place_.on) return;
    if (b !== want) { info.userData.set('Not that one yet', want === acid ? 'The acid goes in first (red bottle).' : 'Now you need the base (blue bottle).'); return; }
    s.held = b; s.byHand = false; s.phase = b === acid ? 'pourAcid' : 'pourBase';
    b.position.y = b.userData.restY + 0.2; b.userData.falling = false;
    render();
  }

  const bottleFor = () => s.phase === 'pourAcid' ? acid : ['pourBase', 'neutral'].includes(s.phase) ? base : null;

  function pour() {
    if (s.pouring || !s.held || s.held !== bottleFor()) return;
    const ml = s.phase === 'pourAcid' ? ACID_ML : s.phase === 'neutral' ? OVERSHOOT_ML : DOSES_ML[s.dose];
    const dx = s.held.position.x - beaker.position.x;
    const side = Math.abs(dx) > 0.05 ? Math.sign(dx) : s.held === acid ? -1 : 1;
    s.pouring = { t: 0, ml, side, isAcid: s.held === acid, acid0: s.acidMl, base0: s.baseMl, from: s.held.position.clone() };
    s.armed = false; render();
  }

  function finishPour() {
    const p = s.pouring, bottleUsed = s.held;
    s.pouring = null; stream.visible = false; bottleUsed.rotation.z = 0; bottleUsed.position.copy(p.from);
    s.history.push([s.baseMl, pH(s.acidMl, s.baseMl)]);
    let finished = false;
    if (s.phase === 'pourAcid') { s.phase = 'pickBase'; finished = true; }
    else if (s.phase === 'neutral') { s.phase = 'over'; finished = true; }
    else if (++s.dose >= DOSES_ML.length) s.phase = 'neutral';
    // A hand keeps holding until it opens. Gaze/tap puts the bottle back when its step is over.
    if ((finished && !s.byHand) || s.input === 'released') { s.input = null; putDown(); }
    s.armed = false;
    drawMeter(); render();
  }

  /** Stop holding. A hand lets go where it is; gaze/tap returns the bottle to its spot. */
  function putDown() {
    const it = s.held; if (!it) return;
    s.held = null; it.rotation.set(0, 0, 0);
    if (!s.byHand) { it.position.copy(it.userData.home); return; }
    s.byHand = false;
    for (const other of items) {          // never leave one object inside another
      if (other === it) continue;
      let dx = it.position.x - other.position.x, dz = it.position.z - other.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.27) {
        if (d < 0.001) { dx = it === acid ? -1 : 1; dz = 0; }
        const k = 0.27 / (Math.hypot(dx, dz) || 1);
        it.position.x = other.position.x + dx * k; it.position.z = other.position.z + dz * k;
      }
    }
    it.userData.falling = true;
  }

  // ---- hand input -----------------------------------------------------------
  const ray = new THREE.Raycaster(), tmp = new THREE.Vector3(), dir = new THREE.Vector3(), m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion(), size = new THREE.Vector3();

  /** World-space direction through a camera-image point. */
  function handDir(x, y) {
    const gain = mode === 'ar' ? 1 : 1.25;   // AR must match the picture exactly; VR gets extra reach
    return dir.set((x - 0.5) * 2 * hands.tanX() * gain, -(y - 0.5) * 2 * hands.tanY() * gain, -1)
      .normalize().applyQuaternion(vr.head.quaternion);
  }

  /** Where a held object (or the cursor) sits along the hand direction. */
  function carryPoint(d, out) {
    let t;
    if (mode === 'ar') {
      const planeY = deskY + CARRY * AR_SCALE;
      t = d.y < -0.05 ? (planeY - EYE.y) / d.y : 1;
      t = THREE.MathUtils.clamp(t, 0.2, 1.1);
    } else t = d.z < -0.15 ? Math.min(3, (VR_TABLE.z + 0.12 - EYE.z) / d.z) : 1.6;
    return out.copy(d).multiplyScalar(t).add(EYE);
  }

  function itemAt(d) {
    let best = null, bestA = Infinity;
    table.updateMatrixWorld();
    for (const it of items) {
      table.localToWorld(tmp.copy(it.position).setY(it.position.y + it.userData.mid)).sub(EYE);
      const a = d.angleTo(tmp), reach = Math.atan(0.2 * table.scale.x / tmp.length()) + 0.03;
      if (a < reach && a < bestA) { best = it; bestA = a; }
    }
    return best;
  }

  /** The point on the movement plane under the hand or finger, in table space. */
  function onPlane(d, out) {
    carryPoint(d, out); table.updateMatrixWorld();
    return table.worldToLocal(out);
  }

  function grab(it, d, input) {
    if (s.held && s.held !== it) putDown();
    // Remember where it was taken, so it never jumps: it only moves as far as you move.
    s.offset.copy(it.position).sub(onPlane(d, tmp));
    if (mode === 'ar') s.offset.y = 0;
    s.held = it; s.byHand = true; s.input = input; s.hover = 0; s.snapped = false; it.userData.falling = false;
    s.armed = Math.hypot(it.position.x - beaker.position.x, it.position.z - beaker.position.z) > SNAP;
    if (it === acid && s.phase === 'pickAcid') s.phase = 'pourAcid';
    if (it === base && s.phase === 'pickBase') s.phase = 'pourBase';
    render();
  }
  function letGo() {
    if (s.phase === 'pourAcid') s.phase = 'pickAcid';
    if (s.phase === 'pourBase') s.phase = 'pickBase';
    charge.visible = false; s.snapped = false;
    putDown(); render();
  }

  /** Move the held object after the hand or finger, and pour when it reaches the beaker. */
  function follow(d, dt) {
    const it = s.held, u = it.userData, bp = beaker.position;
    onPlane(d, tmp).add(s.offset);
    const x = THREE.MathUtils.clamp(tmp.x, -0.85, 0.85);
    const z = mode === 'ar' ? THREE.MathUtils.clamp(tmp.z, -0.55, 0.2) : 0;    // front edge is for buttons
    const y = mode === 'ar' ? u.restY + LIFT : THREE.MathUtils.clamp(tmp.y, u.restY, 0.85);
    const k = Math.min(1, dt * 18);
    const pourable = it === acid || it === base;
    const gap = Math.hypot(x - bp.x, z - bp.z);
    const near = pourable && gap < (s.snapped ? UNSNAP : SNAP) && (mode === 'ar' || y > bp.y + 0.2);
    if (pourable && !near && gap > SNAP) { s.armed = true; s.hover = 0; }   // moving away re-arms the next dose
    s.snapped = near && s.armed && it === bottleFor();
    if (near && s.armed && !s.snapped && ['pickAcid', 'pourAcid'].includes(s.phase)) {
      s.armed = false; info.userData.set('Not that one yet', 'The acid goes in first (red bottle).');
    }
    charge.visible = s.snapped;
    if (!s.snapped) { it.position.x += (x - it.position.x) * k; it.position.y += (y - it.position.y) * k; it.position.z += (z - it.position.z) * k; return; }
    const side = it === acid ? -1 : 1;
    it.position.lerp(tmp.set(bp.x + side * 0.2, bp.y + BEAKER_H + 0.2, bp.z), k);
    s.hover += dt;
    charge.position.set(bp.x, bp.y + BEAKER_H + 0.02, bp.z); charge.scale.setScalar(1.6 - Math.min(1, s.hover / 0.7) * 0.75);
    if (s.hover >= 0.7) { s.hover = 0; charge.visible = false; pour(); }
  }

  let lastStatus = '';
  function handInput(dt) {
    const key = `${hands.status}${hands.present}${hands.pinch}`;
    if (key !== lastStatus) { lastStatus = key; render(); }
    joints.visible = cursor.visible = bones.visible = hands.present;
    if (!hands.present) {
      if (s.byHand && s.held && s.input === 'hand' && !s.pouring) letGo();
      s.wasPinch = false; s.press = null; return null;
    }
    const jr = mode === 'ar' ? 0.007 : 0.016;
    hands.points.forEach((p, i) => {
      carryPoint(handDir(p.x, p.y), tmp);
      joints.setMatrixAt(i, m4.compose(tmp, q.identity(), size.setScalar(jr)));
      spots[i].copy(tmp);
    });
    joints.instanceMatrix.needsUpdate = true;
    BONES.forEach((joint, k) => bones.geometry.attributes.position.setXYZ(k, spots[joint].x, spots[joint].y, spots[joint].z));
    bones.geometry.attributes.position.needsUpdate = true;
    const d = handDir(hands.x, hands.y);
    carryPoint(d, cursor.position); cursor.lookAt(EYE);
    cursor.scale.setScalar(mode === 'ar' ? 0.016 : 0.035);
    cursor.material.color.set(hands.pinch ? '#ffd23f' : '#ffffff');

    const started = hands.pinch && !s.wasPinch; s.wasPinch = hands.pinch;
    if (place_.on) { if (started) confirmPlace(); return null; }
    if (!hands.pinch) s.press = null;
    if (s.pouring || s.input === 'touch' && s.held && s.byHand) return null;
    if (started) {
      const it = itemAt(d);
      if (it) grab(it, d.clone(), 'hand');
      else { s.press = buttonAt(d); s.pressed = 0; }
    }
    // A button is pressed only when the pinch rests on it.
    if (s.press) {
      if (buttonAt(d) !== s.press) s.press = null;
      else {
        s.press.scale.setScalar(1 + 0.15 * Math.min(1, (s.pressed += dt) / HOLD_PRESS));
        if (s.pressed >= HOLD_PRESS) { const b = s.press; s.press = null; b.scale.setScalar(1); b.userData.onSelect(); }
      }
    }
    if (s.held && s.byHand && s.input === 'hand' && !s.pouring) {
      if (!hands.pinch) letGo(); else follow(handDir(hands.x, hands.y), dt);
    }
    return s.held || !hands.present ? null : itemAt(handDir(hands.x, hands.y));
  }
  function buttonAt(d) {
    ray.set(EYE, d); vr.scene.updateMatrixWorld();
    return ray.intersectObjects(vr.selectables().filter(o => o.geometry.type === 'PlaneGeometry'), false)[0]?.object ?? null;
  }

  // ---- touch: drag objects with a finger (handheld) --------------------------
  function touchDir(p) {
    ray.setFromCamera(p, vr.head);
    return ray.ray.direction.clone();
  }
  const touch = {
    down(p) {
      if (!group.visible || place_.on || s.pouring || (s.held && s.byHand)) return false;
      vr.head.updateMatrixWorld();
      if (buttonAt(touchDir(p))) return false;
      const it = itemAt(touchDir(p));
      if (!it) return false;
      touching = { it, start: p.clone(), now: p.clone(), dragging: false };
      return true;
    },
    move(p) {
      if (!touching) return;
      touching.now.copy(p);
      if (!touching.dragging && p.distanceTo(touching.start) > 0.04 && !s.pouring) {
        touching.dragging = true; grab(touching.it, touchDir(touching.start), 'touch');
      }
    },
    up(cancelled) {
      const t = touching; touching = null;
      if (!t) return;
      if (t.dragging) { if (!s.pouring && s.held === t.it) letGo(); else if (s.pouring) s.input = 'released'; }
      else if (!cancelled && !t.it.userData.hit.userData.disabled) t.it.userData.hit.userData.onSelect();
    }
  };

  // ---- placing the setup on a real desk -------------------------------------
  const spot = new THREE.Vector3();
  function updatePlacing(dt) {
    const d = dir.set(0, 0, -1).applyQuaternion(vr.head.quaternion);
    const was = place_.valid;
    place_.valid = d.y < -0.25;
    if (place_.valid) {
      spot.copy(d).multiplyScalar((deskY - EYE.y) / d.y).add(EYE);
      const flat = Math.hypot(spot.x, spot.z), clamped = THREE.MathUtils.clamp(flat, 0.35, 1);
      if (flat > 0.001) { spot.x *= clamped / flat; spot.z *= clamped / flat; }
      else spot.set(0, deskY, -0.35);
      table.position.set(spot.x, deskY, spot.z);
      table.rotation.set(0, Math.atan2(-spot.x, -spot.z), 0);   // front of the setup faces you
    }
    table.visible = place_.valid;
    if (was !== place_.valid) render();
    // Count down only while the view is steady, so it never places by surprise.
    if (!place_.valid || spot.distanceTo(place_.last) > 0.03) { place_.still = 0; place_.last.copy(spot); }
    else place_.still += dt;
    const left = place_.still > 1 ? Math.max(1, Math.ceil(4 - place_.still)) : 0;
    if (left !== place_.left) { place_.left = left; render(); }
    if (vr.state.gazeOn && place_.still > 4 && !vr.gaze.grace) confirmPlace();
  }

  function update(t, dt) {
    if (mode === 'ar') { layoutHud(); if (place_.on) updatePlacing(dt); }
    const hovered = handInput(dt);
    if (touching?.dragging && s.held === touching.it && s.input === 'touch' && !s.pouring) follow(touchDir(touching.now), dt);
    halo.visible = !!hovered && !place_.on && !s.pouring;
    if (halo.visible) halo.position.set(hovered.position.x, 0.006, hovered.position.z);
    for (const it of items) {
      if (it.userData.falling) {
        it.position.y = Math.max(it.userData.restY, it.position.y - dt * 1.4);
        if (it.position.y === it.userData.restY) it.userData.falling = false;
      }
      it.userData.shadow.position.set(it.position.x, 0.002, it.position.z);
    }
    const p = s.pouring; if (!p) return;
    p.t = Math.min(1, p.t + dt / POUR_S);
    const b = s.held, go = Math.min(1, p.t / 0.25), bp = beaker.position;
    b.position.lerpVectors(p.from, tmp.set(bp.x + p.side * 0.17, bp.y + BEAKER_H + 0.2, bp.z), go);
    b.rotation.z = p.side * 1.9 * go;
    const f = THREE.MathUtils.clamp((p.t - 0.25) / 0.7, 0, 1);
    if (p.isAcid) s.acidMl = p.acid0 + p.ml * f; else s.baseMl = p.base0 + p.ml * f;
    stream.visible = p.t > 0.25 && p.t < 0.95;
    const top = b.position.y - 0.06, bottom = bp.y + liquid.position.y + liquid.scale.y / 2;
    stream.scale.y = Math.max(0.01, top - bottom); stream.position.set(bp.x + p.side * 0.01, (top + bottom) / 2, bp.z);
    setLiquid();
    if ((p.drawn = (p.drawn || 0) + dt) > 0.1) { p.drawn = 0; drawMeter(); }   // ~10 redraws a second is plenty
    if (p.t >= 1) finishPour();
  }

  /** Remove view-locked panels when leaving the module. */
  function leave() { if (mode === 'ar') for (const o of [info, status, meter]) group.add(o); }

  setMode('vr');
  vr.touch = touch;
  return { group, table, items, state: s, placing: place_,
    enter() { if (mode === 'ar') for (const o of [info, status, meter]) vr.head.add(o); render(); }, update, reset, setMode, confirmPlace, leave };
}
