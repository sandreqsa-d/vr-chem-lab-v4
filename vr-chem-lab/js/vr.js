// js/vr.js — Wide-FOV Stereo Renderer, Gaze Reticle, FPS Counter & Step-Impulse Walking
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

export function createVR() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  document.body.prepend(renderer.domElement);

  const fpsBadge = document.createElement('div');
  fpsBadge.id = 'fpsCounter';
  fpsBadge.style.cssText =
    'position:fixed;top:10px;left:10px;z-index:9999;padding:4px 9px;border-radius:6px;' +
    'background:rgba(8,13,23,0.78);border:1px solid rgba(56,189,248,0.45);color:#34d399;' +
    'font:700 12px/1.2 monospace;pointer-events:none;user-select:none;';
  fpsBadge.textContent = 'FPS: --';
  document.body.appendChild(fpsBadge);

  let fpsFrames = 0;
  let fpsLastTime = performance.now();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9eb3c9');

  // Wide 90° FOV + natural arm-distance stance so the entire table & menu fit in one view
  const START_POS = new THREE.Vector3(0, 1.50, 0.28);
  const head = new THREE.PerspectiveCamera(90, innerWidth / innerHeight, 0.04, 35);
  head.position.copy(START_POS);
  head.rotation.order = 'YXZ';
  scene.add(head);

  // Subtle center gaze dot & radial progress ring attached to head camera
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
    stereoCal.convergence = THREE.MathUtils.clamp(stereoCal.convergence + delta, -0.06, 0.14);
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

  const look = { yaw: 0, pitch: -0.36 };
  let gyroYawOffset = null;
  let rawAlpha = 0, rawBeta = 0, rawGamma = 0;
  let hasGyro = false;

  const moveInput = { forward: 0, right: 0 };
  const keys = {};
  window.addEventListener('keydown', (e) => { keys[e.code] = true; });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  let dragging = false, lastX = 0, lastY = 0;
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (e.button === 2 || e.shiftKey) {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    }
  });
  window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    look.yaw -= (e.clientX - lastX) * 0.004;
    look.pitch = THREE.MathUtils.clamp(look.pitch - (e.clientY - lastY) * 0.004, -1.35, 1.25);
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

  // Real-life step walking (head tilt does NOT move)
  let stepMomentum = 0;
  let lastStepTime = 0;
  let lastVertAcc = 0;

  window.addEventListener('devicemotion', (e) => {
    const lin = e.acceleration;
    const accG = e.accelerationIncludingGravity;
    const now = performance.now();

    if (lin && (lin.x !== null || lin.y !== null || lin.z !== null)) {
      const mag = Math.hypot(lin.x || 0, lin.y || 0, lin.z || 0);
      if (mag > 1.45 && mag < 14.0 && now - lastStepTime > 340) {
        lastStepTime = now;
        stepMomentum = Math.min(1.1, stepMomentum + 0.42);
      }
    } else if (accG) {
      const total = Math.hypot(accG.x || 0, accG.y || 0, accG.z || 0);
      const delta = Math.abs(total - lastVertAcc);
      lastVertAcc = total;
      if (delta > 1.8 && now - lastStepTime > 360) {
        lastStepTime = now;
        stepMomentum = Math.min(1.0, stepMomentum + 0.38);
      }
    }
  });

  function recenter() {
    head.position.copy(START_POS);
    look.yaw = 0;
    look.pitch = -0.36;
    stepMomentum = 0;
    if (hasGyro) gyroYawOffset = rawAlpha;
  }

  function setCameraPreset(preset) {
    if (preset === 'bench') {
      head.position.set(0, 1.50, 0.28);
      look.yaw = 0;
      look.pitch = -0.36;
    } else if (preset === 'closeup') {
      head.position.set(0, 1.32, 0.04);
      look.yaw = 0;
      look.pitch = -0.28;
    } else if (preset === 'side') {
      head.position.set(0.62, 1.48, 0.16);
      look.yaw = 0.65;
      look.pitch = -0.32;
    }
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

    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(head.quaternion);
    fwd.y = 0;
    if (fwd.lengthSq() > 1e-6) fwd.normalize();
    else fwd.set(0, 0, -1);

    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    stepMomentum = Math.max(0, stepMomentum - dt * 1.45);

    let moveF = moveInput.forward + stepMomentum;
    let moveR = moveInput.right;
    if (keys['KeyW'] || keys['ArrowUp']) moveF += 1;
    if (keys['KeyS'] || keys['ArrowDown']) moveF -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) moveR += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) moveR -= 1;

    const speed = 1.15;
    head.position.addScaledVector(fwd, moveF * speed * dt);
    head.position.addScaledVector(right, moveR * speed * dt);

    head.position.x = THREE.MathUtils.clamp(head.position.x, -1.6, 1.6);
    head.position.z = THREE.MathUtils.clamp(head.position.z, -0.25, 1.8);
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

  function tickFPS() {
    fpsFrames++;
    const now = performance.now();
    if (now - fpsLastTime >= 400) {
      const fps = Math.round((fpsFrames * 1000) / (now - fpsLastTime));
      fpsBadge.textContent = `FPS: ${fps}`;
      fpsBadge.style.color = fps >= 45 ? '#34d399' : fps >= 28 ? '#fbbf24' : '#f87171';
      fpsFrames = 0;
      fpsLastTime = now;
    }
  }

  function render() {
    tickFPS();

    if (!state.stereo) {
      head.aspect = innerWidth / innerHeight;
      head.updateProjectionMatrix();
      renderer.setRenderTarget(null);
      renderer.setViewport(0, 0, innerWidth, innerHeight);
      renderer.setScissorTest(false);
      renderer.render(scene, head);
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