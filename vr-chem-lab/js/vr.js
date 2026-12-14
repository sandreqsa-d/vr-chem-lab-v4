// js/vr.js — Sharp Native-DPR Stereo Renderer, Fixed Close-Up Viewpoint & Head/Gyro Look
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

const CLOSEUP_POS = new THREE.Vector3(0, 1.32, 0.04);

export function createVR() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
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

  let fpsFrames = 0;
  let fpsLastTime = performance.now();
  let frameTimeAccum = 0;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e2ecf5');

  const fixedPos = CLOSEUP_POS.clone();
  const head = new THREE.PerspectiveCamera(90, innerWidth / innerHeight, 0.04, 35);
  head.position.copy(fixedPos);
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

  function adjustConvergence(delta) {
    stereoCal.convergence = THREE.MathUtils.clamp(stereoCal.convergence + delta, -0.12, 0.32);
    localStorage.setItem('vr_chemlab_cal', JSON.stringify(stereoCal));
  }

  let rtLeft = new THREE.WebGLRenderTarget(1024, 1024, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, samples: 2 });
  let rtRight = new THREE.WebGLRenderTarget(1024, 1024, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, samples: 2 });
  const postScene = new THREE.Scene();
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const barrelMat = createStereoBarrelMaterial();
  const postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), barrelMat);
  postScene.add(postQuad);

  // Full native DPR (capped at 1.5x) + MSAA samples eliminates pixelation in VR headset mode
  function resizeTargets() {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    const w = Math.max(512, Math.floor(innerWidth * 0.5 * dpr));
    const h = Math.max(512, Math.floor(innerHeight * dpr));
    rtLeft.setSize(w, h);
    rtRight.setSize(w, h);
  }
  resizeTargets();

  const look = { yaw: 0, pitch: -0.28 };
  let gyroYawOffset = null;
  let rawAlpha = 0, rawBeta = 0, rawGamma = 0;
  let hasGyro = false;

  const moveInput = { forward: 0, right: 0 };

  let dragging = false, lastX = 0, lastY = 0;
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (e.button === 2 || e.shiftKey || !state.stereo) {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    }
  });
  window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    look.yaw = THREE.MathUtils.clamp(look.yaw - (e.clientX - lastX) * 0.004, -1.35, 1.35);
    look.pitch = THREE.MathUtils.clamp(look.pitch - (e.clientY - lastY) * 0.004, -1.25, 1.15);
    lastX = e.clientX;
    lastY = e.clientY;
  });
  window.addEventListener('pointerup', () => { dragging = false; });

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

  function recenter() {
    fixedPos.copy(CLOSEUP_POS);
    head.position.copy(fixedPos);
    look.yaw = 0;
    look.pitch = -0.28;
    if (hasGyro) gyroYawOffset = rawAlpha;
  }

  function setCameraPreset() {
    recenter();
  }

  function updateHead(dt) {
    if (hasGyro) {
      if (gyroYawOffset === null) gyroYawOffset = rawAlpha;
      const screenAngle = THREE.MathUtils.degToRad(screen.orientation?.angle || window.orientation || 0);
      euler.set(rawBeta, rawAlpha - gyroYawOffset, -rawGamma, 'YXZ');
      gyroQuat.setFromEuler(euler);
      gyroQuat.multiply(q1);
      gyroQuat.multiply(q0.setFromAxisAngle(zee, -screenAngle));
      head.quaternion.slerp(gyroQuat, Math.min(1, dt * 18));
    } else {
      head.rotation.set(look.pitch, look.yaw, 0, 'YXZ');
    }
    head.position.copy(fixedPos);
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
    setGazeProgress,
    updateHead,
    updateGaze,
    render,
  };
}