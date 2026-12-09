import * as THREE from "../vendor/three.module.min.js";
import { createVR } from "./vr.js";
import { buildRoom } from "./room.js";
import { createExperiment } from "./experiment.js";
import { hands } from "./hands.js";

const $ = (id) => document.getElementById(id);

try {
  const vr = createVR();
  const room = buildRoom(vr.scene);

  let running = false,
    wakeLock = null;
  const experiment = createExperiment(vr, (message) => endSession(message));
  vr.scene.add(experiment.group);

  document.querySelectorAll("[data-cam]").forEach((b) => {
    b.onclick = () => {
      document
        .querySelectorAll("[data-cam]")
        .forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      vr.setCameraPreset(b.dataset.cam);
    };
  });

  async function begin(headset) {
    try {
      $("note").textContent = "";
      if (
        typeof DeviceOrientationEvent !== "undefined" &&
        DeviceOrientationEvent.requestPermission
      ) {
        try {
          if (
            (await DeviceOrientationEvent.requestPermission()) !== "granted"
          ) {
            $("note").textContent =
              "Motion access denied: drag or use WASD to look and move around.";
          }
        } catch {}
      }

      if (headset) {
        try {
          await document.documentElement.requestFullscreen?.();
          await screen.orientation?.lock?.("landscape");
        } catch {}
      }

      room.visible = true;
      vr.scene.background = new THREE.Color("#cfd8e3");
      hands.start();

      Object.assign(vr.state, {
        ar: false,
        stereo: headset,
        lensOn: true,
        gazeOn: headset,
        steady: null,
        backdrop: false,
      });
      $("hudTop").style.display = headset ? "none" : "flex";
      try {
        wakeLock = await navigator.wakeLock?.request("screen");
      } catch {}

      $("start").style.display = "none";
      vr.recenter();
      experiment.setMode("vr");
      experiment.enter();
      running = true;
    } catch (err) {
      console.error(err);
      $("note").textContent = `Launch error: ${err.message}`;
    }
  }

  function endSession(message) {
    running = false;
    experiment.leave();
    hands.stop();
    $("hudTop").style.display = "none";
    wakeLock?.release().catch(() => {});
    wakeLock = null;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    $("start").style.display = "flex";
    $("note").textContent = message;
  }

  $("startGlasses").onclick = () => begin(true);
  $("startHand").onclick = () => begin(false);
  $("exit").onclick = () => endSession("Lab session ended.");

  hands
    .preload()
    .then(() => ($("tracker").textContent = "Hand Sensors Ready ✓"))
    .catch(
      () => ($("tracker").textContent = "Mouse / Touch / VR Controls Ready ✓"),
    );

  let last = performance.now();
  vr.renderer.setAnimationLoop((now) => {
    if (now - last < 10) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!running) return;
    vr.updateHead(dt);
    hands.update(now);
    experiment.update(now / 1000, dt);
    vr.updateGaze(dt);
    vr.render();
    vr.adapt(dt);
  });
} catch (err) {
  console.error(err);
  if ($("note")) $("note").textContent = `Startup error: ${err.message}`;
}
