// js/main.js — Main Entry Point for VR ChemLab (Georgian UI, 8th–12th Grade Selector & Dual-Hand/Gaze Controls)
import * as THREE from '../vendor/three.module.min.js';
import { createVR } from './vr.js';
import { buildRoom } from './room.js';
import { createExperiment } from './experiment.js';
import { hands } from './hands.js';

const $ = (id) => document.getElementById(id);

try {
  const vr = createVR();
  const room = buildRoom(vr.scene);

  let running = false;
  let wakeLock = null;

  const experiment = createExperiment(vr);
  vr.scene.add(experiment.group);

  // Camera angle presets for desktop/mobile non-headset mode
  document.querySelectorAll('[data-cam]').forEach((b) => {
    b.onclick = () => {
      document.querySelectorAll('[data-cam]').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      vr.setCameraPreset(b.dataset.cam);
    };
  });

  // Mobile/touch D-pad
  document.querySelectorAll('[data-move]').forEach((btn) => {
    const dir = btn.dataset.move;
    const setDir = (active) => {
      const val = active ? 1 : 0;
      if (dir === 'fwd') vr.moveInput.forward = val;
      if (dir === 'back') vr.moveInput.forward = -val;
      if (dir === 'left') vr.moveInput.right = -val;
      if (dir === 'right') vr.moveInput.right = val;
    };
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      setDir(true);
    });
    btn.addEventListener('pointerup', () => setDir(false));
    btn.addEventListener('pointerleave', () => setDir(false));
    btn.addEventListener('pointercancel', () => setDir(false));
  });

  // VR Stereo Eye Alignment & Fullscreen HUD buttons
  if ($('eyeCloser')) {
    $('eyeCloser').onclick = () => {
      vr.adjustConvergence(0.015);
      updateAlignLabel();
    };
  }
  if ($('eyeWider')) {
    $('eyeWider').onclick = () => {
      vr.adjustConvergence(-0.015);
      updateAlignLabel();
    };
  }
  if ($('vrCenter')) $('vrCenter').onclick = () => vr.recenter();
  if ($('vrExit')) $('vrExit').onclick = () => endSession('VR ლაბორატორიის სესია დასრულდა.');
  if ($('btnFullscreen')) {
    $('btnFullscreen').onclick = () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => { });
      } else {
        document.exitFullscreen?.().catch(() => { });
      }
    };
  }

  function updateAlignLabel() {
    if ($('alignVal')) {
      $('alignVal').textContent = `Align: ${(vr.stereoCal.convergence * 100).toFixed(1)}`;
    }
  }
  updateAlignLabel();

  async function begin(headset) {
    try {
      $('note').textContent = '';

      // Request fullscreen synchronously inside the user tap gesture
      if (headset) {
        const el = document.documentElement;
        const reqFs = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
        reqFs?.call(el, { navigationUI: 'hide' })?.catch(() => { });
        screen.orientation?.lock?.('landscape').catch(() => { });
      }

      if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
        try {
          if ((await DeviceOrientationEvent.requestPermission()) !== 'granted') {
            $('note').textContent = 'მოძრაობის სენსორზე წვდომა არ არის: მიმოიხედეთ ეკრანის გადასმით.';
          }
        } catch { }
      }
      if (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission) {
        try {
          await DeviceMotionEvent.requestPermission();
        } catch { }
      }

      room.visible = true;
      vr.scene.background = new THREE.Color('#dbe6f2');
      hands.start(headset);

      Object.assign(vr.state, {
        ar: false,
        stereo: headset,
        lensOn: true,
        gazeOn: headset,
        steady: null,
        backdrop: false,
      });

      $('hudTop').style.display = headset ? 'none' : 'flex';
      $('walkPad').style.display = headset ? 'none' : 'grid';
      $('vrHud').style.display = headset ? 'flex' : 'none';

      try {
        wakeLock = await navigator.wakeLock?.request('screen');
      } catch { }

      $('start').style.display = 'none';
      vr.recenter();
      experiment.setMode('vr');
      experiment.enter();
      running = true;
      setTimeout(() => window.scrollTo(0, 1), 120);
    } catch (err) {
      console.error(err);
      $('note').textContent = `გაშვების შეცდომა: ${err.message}`;
    }
  }

  function endSession(message) {
    running = false;
    experiment.leave();
    hands.stop();
    $('hudTop').style.display = 'none';
    $('walkPad').style.display = 'none';
    $('vrHud').style.display = 'none';
    vr.moveInput.forward = 0;
    vr.moveInput.right = 0;
    wakeLock?.release().catch(() => { });
    wakeLock = null;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
    $('start').style.display = 'flex';
    $('note').textContent = message;
  }

  $('startGlasses').onclick = () => begin(true);
  $('startHand').onclick = () => begin(false);
  $('exit').onclick = () => endSession('ლაბორატორიის სესია დასრულდა.');

  hands
    .preload()
    .then(() => {
      $('tracker').textContent = 'ხელის სენსორები მზადაა ✓';
    })
    .catch(() => {
      $('tracker').textContent = 'შეხება / მაუსი / VR მზადაა ✓';
    });

  let last = performance.now();
  vr.renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!running) return;
    vr.updateHead(dt);
    hands.update(now);
    experiment.update(now / 1000, dt);
    vr.updateGaze(dt);
    vr.render();
  });
} catch (err) {
  console.error(err);
  if ($('note')) $('note').textContent = `ჩატვირთვის შეცდომა: ${err.message}`;
}