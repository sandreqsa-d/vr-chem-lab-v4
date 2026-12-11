// Zero-flicker WebGL renderer, stereo support, gyro + touch look, and perimeter movement (PC + Mobile).
import * as THREE from '../vendor/three.module.min.js';

export const DWELL = 1.5;
const IPD = 0.064;

export function createVR() {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    stencil: false
  });
  // Fixed pixel ratio prevents periodic buffer resets that cause room flickering
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = false;
  document.body.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const head = new THREE.PerspectiveCamera(65, 1, 0.08, 45);
  head.position.set(0, 1.58, 0.35);
  scene.add(head);
  const eyes = [new THREE.PerspectiveCamera(), new THREE.PerspectiveCamera()];

  const target = new THREE.WebGLRenderTarget(4, 4);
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
      }`,
    depthTest: false,
    depthWrite: false
  });
  const quadScene = new THREE.Scene(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lens));

  const state = { stereo: false, lensOn: true, sensor: false, ar: false, gazeOn: false, steady: null, backdrop: false };

  function viewFov() {
    if (state.stereo) return state.lensOn ? 88 : 78;
    return innerWidth < innerHeight ? 76 : 62;
  }

  function resize() {
    renderer.setSize(innerWidth, innerHeight);
    const s = renderer.getDrawingBufferSize(new THREE.Vector2());
    target.setSize(s.x, s.y);
  }
  addEventListener('resize', resize);
  resize();

  // ---- Head tracking + PC Keyboard + Mobile Touch Walk Pad -----------------
  const orient = { alpha: 0, beta: 0, gamma: 0 };
  const euler = new THREE.Euler(), q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
  const qScreen = new THREE.Quaternion(), qDev = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
  let yawOffset = 0, needCenter = true, dragYaw = 0, dragPitch = -0.18, drag = null;
  const keys = new Set();
  const moveInput = { forward: 0, right: 0 }; // set by mobile D-pad buttons

  addEventListener('keydown', e => {
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    keys.add(e.code);
  });
  addEventListener('keyup', e => keys.delete(e.code));

  addEventListener('wheel', e => {
    if (state.stereo) return;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(head.quaternion);
    head.position.addScaledVector(forward, -Math.sign(e.deltaY) * 0.16);
    clampPerimeter();
  }, { passive: true });

  function clampPerimeter() {
    head.position.x = THREE.MathUtils.clamp(head.position.x, -3.4, 3.4);
    head.position.z = THREE.MathUtils.clamp(head.position.z, -3.3, 2.2);
    head.position.y = THREE.MathUtils.clamp(head.position.y, 1.15, 2.15);
  }

  function setCameraPreset(preset) {
    needCenter = true;
    if (preset === 'front') {
      head.position.set(0, 1.58, 0.35);
      dragYaw = 0; dragPitch = -0.18;
    } else if (preset === 'left') {
      head.position.set(-1.55, 1.52, -1.45);
      dragYaw = -Math.PI / 2; dragPitch = -0.22;
    } else if (preset === 'right') {
      head.position.set(1.55, 1.52, -1.45);
      dragYaw = Math.PI / 2; dragPitch = -0.22;
    } else if (preset === 'closeup') {
      head.position.set(0, 1.38, -0.58);
      dragYaw = 0; dragPitch = -0.32;
    }
  }

  addEventListener('deviceorientation', e => {
    if (e.alpha == null) return;
    Object.assign(orient, { alpha: e.alpha, beta: e.beta, gamma: e.gamma });
    state.sensor = true;
  });

  const el = renderer.domElement;
  const ndc = e => new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
  let touch = null, claimed = null;
  el.addEventListener('pointerdown', e => {
    if (claimed != null || drag) return;
    if (!state.gazeOn && touch?.down(ndc(e))) {
      claimed = e.pointerId;
      el.setPointerCapture?.(e.pointerId);
      return;
    }
    drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY };
  });
  addEventListener('pointercancel', e => { if (e.pointerId === claimed) { claimed = null; touch.up(true); } drag = null; });
  addEventListener('pointerup', e => {
    if (e.pointerId === claimed) { claimed = null; touch.up(false); return; }
    if (drag && !state.gazeOn && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 10) tap(e);
    drag = null;
  });
  addEventListener('pointermove', e => {
    if (e.pointerId === claimed) { touch.move(ndc(e)); return; }
    if (!drag) return;
    dragYaw += (e.clientX - drag.x) * 0.0045;
    dragPitch = THREE.MathUtils.clamp(dragPitch + (e.clientY - drag.y) * 0.0045, -1.25, 1.15);
    drag.x = e.clientX;
    drag.y = e.clientY;
  });

  const aim = new THREE.Quaternion();
  const moveVec = new THREE.Vector3();
  const rightVec = new THREE.Vector3();

  function updateHead(dt = 0.016) {
    // 1. Update rotation first (gyro on phone OR mouse drag / Q-E on PC)
    if (keys.has('KeyQ') || keys.has('ArrowLeft')) dragYaw += 1.4 * dt;
    if (keys.has('KeyE') || keys.has('ArrowRight')) dragYaw -= 1.4 * dt;

    if (state.steady != null) {
      head.quaternion.setFromEuler(euler.set(state.steady, 0, 0, 'YXZ'));
    } else if (!state.sensor) {
      head.quaternion.setFromEuler(euler.set(dragPitch, dragYaw, 0, 'YXZ'));
    } else {
      const r = THREE.MathUtils.degToRad;
      const angle = screen.orientation?.angle ?? window.orientation ?? 0;
      qDev.setFromEuler(euler.set(r(orient.beta), r(orient.alpha), -r(orient.gamma), 'YXZ'));
      qDev.multiply(q1).multiply(qScreen.setFromAxisAngle(Z, -r(angle)));
      const snap = needCenter;
      if (needCenter) {
        const f = new THREE.Vector3(0, 0, -1).applyQuaternion(qDev);
        yawOffset = -Math.atan2(-f.x, -f.z);
        needCenter = false;
      }
      aim.setFromAxisAngle(Y, yawOffset).multiply(qDev);
      head.quaternion.slerp(aim, snap ? 1 : Math.min(1, 0.35 + head.quaternion.angleTo(aim) * 12));
    }

    // 2. Walk in the direction you are currently looking (works with phone gyro + touch D-pad & PC WASD)
    const speed = 1.65 * dt;
    head.getWorldDirection(moveVec);
    moveVec.y = 0;
    if (moveVec.lengthSq() < 1e-5) moveVec.set(0, 0, -1);
    moveVec.normalize();
    rightVec.crossVectors(moveVec, Y).normalize();

    let fwd = moveInput.forward;
    let str = moveInput.right;
    if (keys.has('KeyW') || keys.has('ArrowUp')) fwd += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) fwd -= 1;
    if (keys.has('KeyA')) str -= 1;
    if (keys.has('KeyD')) str += 1;

    if (fwd !== 0) head.position.addScaledVector(moveVec, fwd * speed);
    if (str !== 0) head.position.addScaledVector(rightVec, str * speed);
    clampPerimeter();
  }

  function recenter() {
    needCenter = true;
    setCameraPreset('front');
  }

  // ---- Gaze reticle --------------------------------------------------------
  const reticle = new THREE.Group();
  const top = { depthTest: false, depthWrite: false, transparent: true };
  const ring = (a, b, color, len = Math.PI * 2) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 40, 1, Math.PI / 2, len), new THREE.MeshBasicMaterial({ color, ...top }));
    m.renderOrder = 999;
    reticle.add(m);
    return m;
  };
  ring(0.004, 0.008, 0xffffff);
  ring(0.017, 0.020, 0x000000);
  const progress = ring(0.020, 0.032, 0x38bdf8, 0.001);
  progress.visible = false;
  const arcs = Array.from({ length: 41 }, (_, i) => new THREE.RingGeometry(0.020, 0.032, 40, 1, Math.PI / 2, -Math.PI * 2 * Math.max(i, 0.01) / 40));
  head.add(reticle);

  const ray = new THREE.Raycaster();
  const gaze = { target: null, time: 0, locked: null, grace: 0.8 };
  const shown = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  function selectables() {
    const list = [];
    scene.traverse(o => { if (o.userData.onSelect && shown(o) && !o.userData.disabled) list.push(o); });
    return list;
  }
  let onTapMiss = null;
  function tap(e) {
    head.updateMatrixWorld();
    ray.setFromCamera({ x: e.clientX / innerWidth * 2 - 1, y: 1 - e.clientY / innerHeight * 2 }, head);
    const hit = ray.intersectObjects(selectables(), false)[0];
    if (hit) hit.object.userData.onSelect();
    else onTapMiss?.();
  }
  function updateGaze(dt) {
    head.updateMatrixWorld();
    reticle.visible = state.gazeOn;
    if (!state.gazeOn) { gaze.target = null; gaze.time = 0; return; }
    ray.setFromCamera({ x: 0, y: 0 }, head);
    const list = selectables();
    const hit = ray.intersectObjects(list, false)[0];
    const obj = hit?.object ?? null;
    const dist = hit ? Math.max(0.3, hit.distance - 0.05) : 2;
    reticle.position.z = -dist;
    reticle.scale.setScalar(dist);
    if (gaze.locked && obj !== gaze.locked) gaze.locked = null;
    if (obj !== gaze.target) { gaze.target = obj; gaze.time = 0; }
    gaze.grace = Math.max(0, gaze.grace - dt);
    if (obj && obj !== gaze.locked && !gaze.grace) gaze.time += dt;
    else gaze.time = 0;
    const p = Math.min(1, gaze.time / DWELL);
    progress.visible = p > 0;
    if (p > 0) progress.geometry = arcs[Math.round(p * 40)];
    if (obj) obj.scale.setScalar(1 + 0.05 * Math.min(1, p * 4));
    for (const o of list) if (o !== obj) o.scale.setScalar(1);
    if (p >= 1) { gaze.locked = obj; gaze.time = 0; obj.userData.onSelect(); }
  }

  function render() {
    const w = innerWidth, h = innerHeight;
    head.aspect = w / h;
    head.updateProjectionMatrix();
    head.updateMatrixWorld();
    if (!state.stereo) {
      renderer.setRenderTarget(null);
      renderer.setViewport(0, 0, w, h);
      renderer.setScissorTest(false);
      head.fov = viewFov();
      head.updateProjectionMatrix();
      renderer.render(scene, head);
      return;
    }
    const s = renderer.getDrawingBufferSize(new THREE.Vector2()), half = Math.floor(s.x / 2);
    const dest = state.lensOn ? target : null;
    eyes.forEach((cam, i) => {
      cam.fov = viewFov();
      cam.aspect = half / s.y;
      cam.near = 0.08;
      cam.far = 45;
      cam.updateProjectionMatrix();
      cam.position.set((i ? 1 : -1) * (IPD / 2), 0, 0).applyQuaternion(head.quaternion).add(head.position);
      cam.quaternion.copy(head.quaternion);
      if (dest) {
        dest.viewport.set(i * half, 0, half, s.y);
        dest.scissor.set(i * half, 0, half, s.y);
        dest.scissorTest = true;
        renderer.setRenderTarget(dest);
      } else {
        const pr = renderer.getPixelRatio();
        renderer.setRenderTarget(null);
        renderer.setScissorTest(true);
        renderer.setViewport(i * half / pr, 0, half / pr, h);
        renderer.setScissor(i * half / pr, 0, half / pr, h);
      }
      renderer.render(scene, cam);
    });
    if (dest) {
      renderer.setRenderTarget(null);
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, w, h);
      lens.uniforms.aspect.value = half / s.y;
      renderer.render(quadScene, quadCam);
    }
  }

  return {
    renderer, scene, head, state, gaze, moveInput, updateHead, updateGaze, render, recenter, selectables, viewFov,
    set onTapMiss(fn) { onTapMiss = fn; },
    set touch(handler) { touch = handler; },
    setCameraPreset,
    setLook(yaw, pitch) { dragYaw = yaw; dragPitch = pitch; }
  };
}