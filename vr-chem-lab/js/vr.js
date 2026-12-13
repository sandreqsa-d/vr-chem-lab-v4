// js/vr.js — Fixed-Position Viewpoint Stations, Head/Gyro Look, Extended Convergence Range & FPS Badge
import * as THREE from '../vendor/three.module.min.js';

function createStereoBarrelMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null },
      eyeOffset: { value: new THREE.Vector2(0, 0) },
      k1: { value: 0.14 },
      k2: { value: 0.03 },
      scale: { value: 0.92 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform vec2 eyeOffset;
      uniform float k1;
      uniform float k2;
      uniform float scale;
      varying vec2 vUv;
      void main() {
        vec2 centered = (vUv - 0.5) * 2.0 + eyeOffset;
        float r2 = dot(centered, centered);
        float factor = 1.0 + k1 * r2 + k2 * r2 * r2;
        vec2 distorted = centered * factor * scale;
        vec2 uv = distorted * 0.5 + 0.5;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
          gl_FragColor = vec4(0.02, 0.03, 0.05, 1.0);
          return;
        }
        gl_FragColor = texture2D(tDiffuse, uv);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
}

// Fixed viewpoints near the table: no free room roaming
const STATION_PRESETS = {
  normal:  { pos: new THREE.Vector3(0.00, 1.44, 0.14),  yaw: 0.00,  pitch: -0.34, label: 'Station: Normal (Near Table)' },
  closeup: { pos: new THREE.Vector3(0.00, 1.30, -0.06), yaw: 0.00,  pitch: -0.26, label: 'Station: Close-Up' },
  left:    { pos: new THREE.Vector3(-0.44, 1.44, 0.08), yaw: -0.44, pitch: -0.32, label: 'Station: Left' },
  right:   { pos: new THREE.Vector3(0.44, 1.44, 0.08),  yaw: 0.44,  pitch: -0.32, label: 'Station: Right' },
};
const STATION_ORDER = ['normal', 'closeup', 'left', 'right'];

export function createVR() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  document.body.prepend(renderer.domElement);

  const fpsBadge = document.createElement('div');
  fpsBadge.id = 'fpsCounter';
  fpsBadge.style.cssText =
    'position:fixed;top:10px;left:10px;z-index:9999;padding:4px 9px;border-radius:6px;' +
    'background:rgba(8,13,23,0.82);border:1px solid rgba(56,189,248,0.45);color:#34d399;' +
    'font:700 12px/1.2 monospace;pointer-events:none;user-select:none;';
  fpsBadge.textContent = 'FPS: -- | 0.0 ms';
  document.body.appendChild(fpsBadge);

  const stationBadge = document.createElement('div');
  stationBadge.style.cssText =
    'position:fixed;top:42px;left:10px;z-index:9999;padding:4px 10px;border-radius:6px;' +
    'background:rgba(8,13,23,0.84);border:1px solid rgba(251,191,36,0.55);color:#fde047;' +
    'font:700 12px/1.2 system-ui,sans-serif;pointer-events:none;opacity:0;transition:opacity 0.2s;';
  document.body.appendChild(stationBadge);

  let fpsFrames = 0;
  let fpsLastTime = performance.now();
  let frameTimeAccum = 0;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e2ecf5');

  let stationIdx = 0;
  const targetStationPos = STATION_PRESETS.normal.pos.clone();
  const head = new THREE.PerspectiveCamera(90, innerWidth / innerHeight, 0.04, 35);
  head.position.copy(targetStationPos);
  head.rotation.order = 'YXZ';
  scene.add(head);

  const gazeGroup = new THREE.Group();
  gazeGroup.position.set(0, 0, -0.45);
  head.add(gazeGroup);

  const gazeDot = new THREE.Mesh(
    new THREE.CircleGeometry(0.0028, 16),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthTest: false })
  );
  gazeDot.renderOrder = 10;
  gazeGroup.add(gazeDot);

  const gazeRingMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthTest: false,
  });
  const gazeRing = new THREE.Mesh(new THREE.RingGeometry(0.006, 0.0095, 28), gazeRingMat);
  gazeRing.renderOrder = 10;
  gazeRing.visible = false;
  gazeGroup.add(gazeRing);

  const leftEye = new THREE.PerspectiveCamera(94, (innerWidth * 0.5) / innerHeight, 0.04, 35);
  const rightEye = new THREE.PerspectiveCamera(94, (innerWidth * 0.5) / innerHeight, 0.04, 35);

  const state = {
    ar: false,
    stereo: false,
    lensOn: true,
    gazeOn: false,
    steady: null,
    backdrop: false,
  };

  const savedCal = JSON.parse(localStorage.getItem('vr_chemlab_cal') || '{}');
  const stereoCal = {
    ipd: savedCal.ipd ?? 0.062,
    convergence: savedCal.convergence ?? 0.035,
  };

  // Extended convergence range (-0.12 to +0.32) so the two stereo views can merge cleanly
  function adjustConvergence(delta) {
    stereoCal.convergence = THREE.MathUtils.clamp(stereoCal.convergence + delta, -0.12, 0.32);
    localStorage.setItem('vr_chemlab_cal', JSON.stringify(stereoCal));
  }

  let rtLeft = new THREE.WebGLRenderTarget(800, 800);
  let rtRight = new THREE.WebGLRenderTarget(800, 800);
  const postScene = new THREE.Scene();
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const barrelMat = createStereoBarrelMaterial();
  const postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), barrelMat);
  postScene.add(postQuad);

  function resizeTargets() {
    const dpr = Math.min(devicePixelRatio, 1.25);
    const w = Math.max(256, Math.floor(innerWidth * dpr * 0.5));
    const h = Math.max(256, Math.floor(innerHeight * dpr));
    rtLeft.setSize(w, h);
    rtRight.setSize(w, h);
  }
  resizeTargets();

  const look = { yaw: 0, pitch: -0.34 };
  let gyroYawOffset = null;
  let rawAlpha = 0, rawBeta = 0, rawGamma = 0;
  let hasGyro = false;

  const moveInput = { forward: 0, right: 0 };

  let badgeTimeout = null;
  function flashStationBadge(text) {
    stationBadge.textContent = text;
    stationBadge.style.opacity = '1';
    clearTimeout(badgeTimeout);
    badgeTimeout = setTimeout(() => {
      stationBadge.style.opacity = '0';
    }, 1800);
  }

  function applyStation(name) {
    const preset = STATION_PRESETS[name] || STATION_PRESETS.normal;
    stationIdx = Math.max(0, STATION_ORDER.indexOf(name));
    targetStationPos.copy(preset.pos);
    look.yaw = preset.yaw;
    look.pitch = preset.pitch;
    if (hasGyro) gyroYawOffset = rawAlpha;
    flashStationBadge(preset.label);
  }

  function cycleFixedStation() {
    stationIdx = (stationIdx + 1) % STATION_ORDER.length;
    applyStation(STATION_ORDER[stationIdx]);
    return STATION_ORDER[stationIdx];
  }

  // Hands-free station switch via double-tap (no extra buttons, no hand tracking needed)
  let dragging = false, lastX = 0, lastY = 0, movedDuringDrag = false, lastTap = 0;
  renderer.domElement.addEventListener('pointerdown', (e) => {
    dragging = true;
    movedDuringDrag = false;
    lastX = e.clientX;
    lastY = e.clientY;
  });
  window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    if (Math.hypot(dx, dy) > 6) movedDuringDrag = true;
    look.yaw = THREE.MathUtils.clamp(look.yaw - dx * 0.004, -1.35, 1.35);
    look.pitch = THREE.MathUtils.clamp(look.pitch - dy * 0.004, -1.25, 1.15);
    lastX = e.clientX;
    lastY = e.clientY;
  });
  window.addEventListener('pointerup', (e) => {
    if (dragging && !movedDuringDrag && e.button === 0) {
      const now = performance.now();
      if (now - lastTap < 320) {
        cycleFixedStation();
        lastTap = 0;
      } else {
        lastTap = now;
      }
    }
    dragging = false;
  });

  const zee = new THREE.Vector3(0, 0, 1);
  const euler = new THREE.Euler();
  const q0 = new THREE.Quaternion();
  const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
  const gyroQuat = new THREE.Quaternion();

  window.addEventListener('deviceorientation', (e) => {
    if (e.alpha == null) return;
    hasGyro = true;
    rawAlpha = THREE.MathUtils.degToRad(e.alpha);
    rawBeta = THREE.MathUtils.degToRad(e.beta || 0);
    rawGamma = THREE.MathUtils.degToRad(e.gamma || 0);
  });

  // Hands-free quick head-nod (dip chin down then return) cycles fixed viewpoint stations
  let nodArmed = false;
  let nodCooldown = 0;
  function detectHeadNod(dt, pitchRad) {
    nodCooldown = Math.max(0, nodCooldown - dt);
    if (nodCooldown > 0) return;
    if (pitchRad < -0.62) nodArmed = true;
    else if (nodArmed && pitchRad > -0.38) {
      nodArmed = false;
      nodCooldown = 0.9;
      cycleFixedStation();
    }
  }

  function recenter() {
    applyStation('normal');
    head.position.copy(targetStationPos);
  }

  function setCameraPreset(preset) {
    if (preset === 'bench' || preset === 'front') applyStation('normal');
    else if (preset === 'closeup') applyStation('closeup');
    else if (preset === 'left' || preset === 'side') applyStation('left');
    else if (preset === 'right') applyStation('right');
    else applyStation('normal');
  }

  function updateHead(dt) {
    if (hasGyro) {
      if (gyroYawOffset === null) gyroYawOffset = rawAlpha;
      const screenAngle = THREE.MathUtils.degToRad(screen.orientation?.angle || window.orientation || 0);
      euler.set(rawBeta, rawAlpha - gyroYawOffset, -rawGamma, 'YXZ');
      gyroQuat.setFromEuler(euler);
      gyroQuat.multiply(q1);
      gyroQuat.multiply(q0.setFromAxisAngle(zee, -screenAngle));
      head.quaternion.slerp(gyroQuat, 0.35);
    } else {
      head.rotation.set(look.pitch, look.yaw, 0, 'YXZ');
    }

    head.position.lerp(targetStationPos, 1 - Math.exp(-10 * dt));
    const eulerNow = new THREE.Euler().setFromQuaternion(head.quaternion, 'YXZ');
    detectHeadNod(dt, eulerNow.x);
  }

  function setGazeProgress(progress) {
    if (progress > 0.02) {
      gazeRing.visible = true;
      gazeRing.scale.setScalar(0.65 + progress * 0.9);
      gazeDot.material.color.setHex(0x10b981);
    } else {
      gazeRing.visible = false;
      gazeDot.material.color.setHex(0xffffff);
    }
  }

  function updateGaze() {}

  function tickFPS(renderMs) {
    fpsFrames++;
    frameTimeAccum += renderMs;
    const now = performance.now();
    if (now - fpsLastTime >= 400) {
      const fps = Math.round((fpsFrames * 1000) / (now - fpsLastTime));
      const avgMs = (frameTimeAccum / fpsFrames).toFixed(1);
      fpsBadge.textContent = `FPS: ${fps} | ${avgMs} ms`;
      fpsBadge.style.color = fps >= 45 ? '#34d399' : fps >= 28 ? '#fbbf24' : '#f87171';
      fpsFrames = 0;
      frameTimeAccum = 0;
      fpsLastTime = now;
    }
  }

  function render() {
    const t0 = performance.now();

    if (!state.stereo) {
      head.aspect = innerWidth / innerHeight;
      head.updateProjectionMatrix();
      renderer.setRenderTarget(null);
      renderer.setViewport(0, 0, innerWidth, innerHeight);
      renderer.setScissorTest(false);
      renderer.render(scene, head);
      tickFPS(performance.now() - t0);
      return;
    }

    head.updateMatrixWorld();
    const halfIpd = stereoCal.ipd * 0.5;
    leftEye.position.set(-halfIpd, 0, 0).applyMatrix4(head.matrixWorld);
    rightEye.position.set(halfIpd, 0, 0).applyMatrix4(head.matrixWorld);
    leftEye.quaternion.copy(head.quaternion);
    rightEye.quaternion.copy(head.quaternion);

    const eyeAspect = (innerWidth * 0.5) / innerHeight;
    leftEye.aspect = eyeAspect;
    rightEye.aspect = eyeAspect;
    leftEye.updateProjectionMatrix();
    rightEye.updateProjectionMatrix();

    renderer.setScissorTest(false);
    renderer.setRenderTarget(rtLeft);
    renderer.clear();
    renderer.render(scene, leftEye);

    renderer.setRenderTarget(rtRight);
    renderer.clear();
    renderer.render(scene, rightEye);

    renderer.setRenderTarget(null);
    renderer.setScissorTest(true);

    const halfW = Math.floor(innerWidth * 0.5);

    renderer.setViewport(0, 0, halfW, innerHeight);
    renderer.setScissor(0, 0, halfW, innerHeight);
    barrelMat.uniforms.tDiffuse.value = rtLeft.texture;
    barrelMat.uniforms.eyeOffset.value.set(-stereoCal.convergence, 0);
    renderer.render(postScene, postCam);

    renderer.setViewport(halfW, 0, innerWidth - halfW, innerHeight);
    renderer.setScissor(halfW, 0, innerWidth - halfW, innerHeight);
    barrelMat.uniforms.tDiffuse.value = rtRight.texture;
    barrelMat.uniforms.eyeOffset.value.set(stereoCal.convergence, 0);
    renderer.render(postScene, postCam);

    renderer.setScissorTest(false);
    tickFPS(performance.now() - t0);
  }

  window.addEventListener('resize', () => {
    renderer.setSize(innerWidth, innerHeight);
    resizeTargets();
  });

  return {
    renderer,
    scene,
    head,
    state,
    stereoCal,
    moveInput,
    adjustConvergence,
    recenter,
    setCameraPreset,
    applyStation,
    cycleFixedStation,
    setGazeProgress,
    updateHead,
    updateGaze,
    render,
  };
}