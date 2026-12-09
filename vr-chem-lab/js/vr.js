// Stereo rendering, lens pre-distortion, head tracking and the gaze reticle.
import * as THREE from '../vendor/three.module.min.js';
import { hands } from './hands.js';

export const DWELL = 1.6;           // seconds of staring needed to select
const IPD = 0.064;

export function createVR() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'default' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  document.body.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  const head = new THREE.PerspectiveCamera(75, 1, 0.05, 40);
  head.position.set(0, 1.6, 0); scene.add(head);
  const eyes = [new THREE.PerspectiveCamera(), new THREE.PerspectiveCamera()];

  const target = new THREE.WebGLRenderTarget(4, 4, { samples: 2 });
  target.texture.colorSpace = THREE.SRGBColorSpace;
  const lens = new THREE.ShaderMaterial({
    uniforms: { map: { value: target.texture }, aspect: { value: 1 }, k1: { value: 0.22 }, k2: { value: 0.12 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `uniform sampler2D map; uniform float aspect,k1,k2; varying vec2 vUv;
      void main(){
        float eye = step(0.5, vUv.x);
        vec2 p = vec2(vUv.x*2.0-eye, vUv.y)*2.0-1.0;
        vec2 q = vec2(p.x*aspect, p.y);
        float r2 = dot(q,q);
        vec2 s = p*(1.0+k1*r2+k2*r2*r2)/(1.0+k1*0.5);
        if (max(abs(s.x),abs(s.y))>1.0) { gl_FragColor=vec4(0.,0.,0.,1.); return; }
        s = s*0.5+0.5;
        gl_FragColor = texture2D(map, vec2((s.x+eye)*0.5, s.y));
        #include <colorspace_fragment>
      }`, depthTest: false, depthWrite: false });
  const quadScene = new THREE.Scene(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lens));

  // steady: a fixed downward pitch used in handheld camera mode, so objects never swim.
  const state = { stereo: false, lensOn: true, sensor: false, ar: false, gazeOn: true, steady: null, backdrop: false };

  // Camera passthrough: a head-locked screen drawn at the camera's true angular size.
  const feed = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, toneMapped: false }));
  feed.position.z = -20; feed.renderOrder = -10; feed.visible = false; head.add(feed);
  function setFeed(video) {
    feed.material.map?.dispose(); feed.material.map = null; feed.visible = !!video;
    if (!video) return;
    const tex = new THREE.VideoTexture(video); tex.colorSpace = THREE.SRGBColorSpace;
    feed.material.map = tex; feed.material.needsUpdate = true;
  }
  /** Vertical field of view used for one view. Handheld AR shows the whole camera picture. */
  function viewFov() {
    if (state.stereo) return state.ar ? 80 : state.lensOn ? 90 : 80;
    if (!state.ar || state.backdrop) return innerWidth < innerHeight ? 90 : 70;
    const t = Math.max(hands.tanY(), hands.tanX() * innerHeight / innerWidth);
    return 2 * THREE.MathUtils.radToDeg(Math.atan(t));
  }
  const MAX_RATIO = Math.min(devicePixelRatio, 1.5);
  let ratio = MAX_RATIO, frames = 0, spent = 0;
  /** Lower the resolution on slow phones, raise it again when there is headroom. */
  function adapt(dt) {
    spent += dt; if (++frames < 90) return;
    const avg = spent / frames; frames = spent = 0;
    const next = avg > 0.022 ? Math.max(0.7, ratio - 0.15) : avg < 0.0175 ? Math.min(MAX_RATIO, ratio + 0.05) : ratio;
    if (next !== ratio) { ratio = next; renderer.setPixelRatio(ratio); resize(); }
  }
  function resize() {
    renderer.setSize(innerWidth, innerHeight);
    const s = renderer.getDrawingBufferSize(new THREE.Vector2());
    target.setSize(s.x, s.y);
  }
  addEventListener('resize', resize); resize();

  // ---- head tracking -------------------------------------------------------
  const orient = { alpha: 0, beta: 0, gamma: 0 };
  const euler = new THREE.Euler(), q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
  const qScreen = new THREE.Quaternion(), qDev = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
  let yawOffset = 0, needCenter = true, dragYaw = 0, dragPitch = 0, drag = null;
  addEventListener('deviceorientation', e => {
    if (e.alpha == null) return;
    Object.assign(orient, { alpha: e.alpha, beta: e.beta, gamma: e.gamma }); state.sensor = true;
  });
  const el = renderer.domElement;
  const ndc = e => new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
  let touch = null, claimed = null;        // an app handler may take over a touch (dragging objects)
  el.addEventListener('pointerdown', e => {
    if (claimed != null || drag) return;   // one finger at a time
    if (!state.gazeOn && touch?.down(ndc(e))) { claimed = e.pointerId; el.setPointerCapture?.(e.pointerId); return; }
    drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY };
  });
  addEventListener('pointercancel', e => { if (e.pointerId === claimed) { claimed = null; touch.up(true); } drag = null; });
  addEventListener('pointerup', e => {
    if (e.pointerId === claimed) { claimed = null; touch.up(false); return; }
    // Without a headset, a tap selects.
    if (drag && !state.gazeOn && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 10) tap(e);
    drag = null;
  });
  addEventListener('pointermove', e => {
    if (e.pointerId === claimed) { touch.move(ndc(e)); return; }
    if (!drag) return;
    dragYaw += (e.clientX - drag.x) * 0.004;
    dragPitch = THREE.MathUtils.clamp(dragPitch + (e.clientY - drag.y) * 0.004, -1.3, 1.3);
    drag.x = e.clientX; drag.y = e.clientY;
  });

  const aim = new THREE.Quaternion();
  function updateHead() {
    if (state.steady != null) { head.quaternion.setFromEuler(euler.set(state.steady, 0, 0, 'YXZ')); return; }
    if (!state.sensor) { head.quaternion.setFromEuler(euler.set(dragPitch, dragYaw, 0, 'YXZ')); return; }
    const r = THREE.MathUtils.degToRad;
    const angle = screen.orientation?.angle ?? window.orientation ?? 0;
    qDev.setFromEuler(euler.set(r(orient.beta), r(orient.alpha), -r(orient.gamma), 'YXZ'));
    qDev.multiply(q1).multiply(qScreen.setFromAxisAngle(Z, -r(angle)));
    const snap = needCenter;
    if (needCenter) {
      const f = new THREE.Vector3(0, 0, -1).applyQuaternion(qDev);
      yawOffset = -Math.atan2(-f.x, -f.z); needCenter = false;
    }
    aim.setFromAxisAngle(Y, yawOffset).multiply(qDev);
    // Damp sensor jitter when nearly still; follow real head turns immediately.
    head.quaternion.slerp(aim, snap ? 1 : Math.min(1, 0.3 + head.quaternion.angleTo(aim) * 12));
  }
  const recenter = () => { needCenter = true; dragYaw = dragPitch = 0; };

  // ---- gaze reticle --------------------------------------------------------
  const reticle = new THREE.Group();
  const top = { depthTest: false, depthWrite: false, transparent: true };
  const ring = (a, b, color, len = Math.PI * 2) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 40, 1, Math.PI / 2, len), new THREE.MeshBasicMaterial({ color, ...top }));
    m.renderOrder = 999; reticle.add(m); return m;
  };
  ring(0.004, 0.008, 0xffffff); ring(0.017, 0.020, 0x000000);
  const progress = ring(0.020, 0.032, 0xffd23f, 0.001); progress.visible = false;
  const arcs = Array.from({ length: 41 }, (_, i) => new THREE.RingGeometry(0.020, 0.032, 40, 1, Math.PI / 2, -Math.PI * 2 * Math.max(i, 0.01) / 40));
  head.add(reticle);

  const ray = new THREE.Raycaster();
  const gaze = { target: null, time: 0, locked: null, grace: 0.8 };
  const shown = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  function selectables() {
    const list = []; scene.traverse(o => { if (o.userData.onSelect && shown(o) && !o.userData.disabled) list.push(o); });
    return list;
  }
  let onTapMiss = null;
  function tap(e) {
    head.updateMatrixWorld();
    ray.setFromCamera({ x: e.clientX / innerWidth * 2 - 1, y: 1 - e.clientY / innerHeight * 2 }, head);
    const hit = ray.intersectObjects(selectables(), false)[0];
    if (hit) hit.object.userData.onSelect(); else onTapMiss?.();
  }
  function updateGaze(dt) {
    head.updateMatrixWorld();
    reticle.visible = state.gazeOn;
    if (!state.gazeOn) { gaze.target = null; gaze.time = 0; return; }
    ray.setFromCamera({ x: 0, y: 0 }, head);
    const list = selectables();
    const hit = ray.intersectObjects(list, false)[0];
    const obj = hit?.object ?? null;
    const dist = hit ? Math.max(0.3, hit.distance - 0.05) : 2;   // sit on the target to avoid double vision
    reticle.position.z = -dist; reticle.scale.setScalar(dist);
    if (gaze.locked && obj !== gaze.locked) gaze.locked = null;  // look away to re-arm
    if (obj !== gaze.target) { gaze.target = obj; gaze.time = 0; }
    gaze.grace = Math.max(0, gaze.grace - dt);
    if (obj && obj !== gaze.locked && !gaze.grace) gaze.time += dt; else gaze.time = 0;
    const p = Math.min(1, gaze.time / DWELL);
    progress.visible = p > 0;
    if (p > 0) progress.geometry = arcs[Math.round(p * 40)];
    if (obj) obj.scale.setScalar(1 + 0.05 * Math.min(1, p * 4));
    for (const o of list) if (o !== obj) o.scale.setScalar(1);
    if (p >= 1) { gaze.locked = obj; gaze.time = 0; obj.userData.onSelect(); }
  }

  // ---- render --------------------------------------------------------------
  function render() {
    const w = innerWidth, h = innerHeight;
    head.aspect = w / h; head.updateProjectionMatrix(); head.updateMatrixWorld();
    if (feed.visible) {
      // Behind menu panels the picture only needs to fill the screen; in the experiment it is true to scale.
      const t = Math.tan(THREE.MathUtils.degToRad(viewFov() / 2));
      const zoom = state.backdrop && !state.stereo ? Math.max(t / hands.tanY(), t * w / h / hands.tanX()) : 1;
      feed.scale.set(40 * hands.tanX() * zoom * (hands.mirror ? -1 : 1), 40 * hands.tanY() * zoom, 1);
    }
    feed.material.side = hands.mirror ? THREE.DoubleSide : THREE.FrontSide;
    if (!state.stereo) {
      renderer.setRenderTarget(null); renderer.setViewport(0, 0, w, h); renderer.setScissorTest(false);
      head.fov = viewFov(); head.updateProjectionMatrix();
      renderer.render(scene, head); return;
    }
    const s = renderer.getDrawingBufferSize(new THREE.Vector2()), half = Math.floor(s.x / 2);
    const dest = state.lensOn ? target : null;
    eyes.forEach((cam, i) => {
      cam.fov = viewFov(); cam.aspect = half / s.y; cam.near = 0.05; cam.far = 40; cam.updateProjectionMatrix();
      cam.position.set((i ? 1 : -1) * (state.ar ? 0 : IPD / 2), 0, 0).applyQuaternion(head.quaternion).add(head.position);
      cam.quaternion.copy(head.quaternion);
      if (dest) { dest.viewport.set(i * half, 0, half, s.y); dest.scissor.set(i * half, 0, half, s.y); dest.scissorTest = true; renderer.setRenderTarget(dest); }
      else { const pr = renderer.getPixelRatio(); renderer.setRenderTarget(null); renderer.setScissorTest(true);
             renderer.setViewport(i * half / pr, 0, half / pr, h); renderer.setScissor(i * half / pr, 0, half / pr, h); }
      renderer.render(scene, cam);
    });
    if (dest) { renderer.setRenderTarget(null); renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h); lens.uniforms.aspect.value = half / s.y; renderer.render(quadScene, quadCam); }
  }

  return { renderer, scene, head, state, gaze, updateHead, updateGaze, render, recenter, selectables, setFeed, viewFov,
           set onTapMiss(fn) { onTapMiss = fn; }, set touch(handler) { touch = handler; }, adapt,
           setLook(yaw, pitch) { dragYaw = yaw; dragPitch = pitch; } };
}
