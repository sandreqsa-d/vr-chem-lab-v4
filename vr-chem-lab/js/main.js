import * as THREE from "../vendor/three.module.min.js";
import { createVR } from "./vr.js";
import { buildRoom } from "./room.js";
import { button, place } from "./ui.js";
import { createPath } from "./path.js";
import { createWorld } from "./world.js";
import { createExperiment } from "./experiment.js";
import { hands } from "./hands.js";

const $ = (id) => document.getElementById(id);
const vr = createVR();
const room = buildRoom(vr.scene);

let running = false,
  current = "experiment",
  wakeLock = null;
const scenes = {};

function go(name) {
  current = name;
  for (const [k, s] of Object.entries(scenes)) s.group.visible = k === name;
  scenes[name].enter();
  NAV.forEach(([id, label], i) =>
    navButtons[i].userData.setLabel(label, id === name ? "#38bdf8" : "#ffffff"),
  );
  document
    .querySelectorAll("#tabs button")
    .forEach((b) => b.classList.toggle("active", b.dataset.go === name));
  if (name !== "experiment") scenes.experiment.leave();
  vr.gaze.grace = 0.8;
}

scenes.path = createPath((n) => go(n));
scenes.world = createWorld();
scenes.experiment = createExperiment(vr, (message) => endSession(message));
for (const s of Object.values(scenes)) vr.scene.add(s.group);

const NAV = [
  ["path", "1 Path"],
  ["world", "2 Uses"],
  ["experiment", "3 Lab Bench"],
  ["center", "Reset View"],
  ["exit", "Exit"],
];
const navButtons = NAV.map(([id, label], i) => {
  const b = button(
    `nav-${id}`,
    label,
    0.32,
    0.13,
    () =>
      id === "exit"
        ? endSession("Lab session ended.")
        : id === "center"
          ? vr.recenter()
          : go(id),
    "#ffffff",
  );
  place(b, (i - 2) * 0.34, 0.68, -1.05, vr.scene);
  return b;
});

document
  .querySelectorAll("#tabs button")
  .forEach((b) => (b.onclick = () => go(b.dataset.go)));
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
  $("note").textContent = "";
  try {
    if (
      typeof DeviceOrientationEvent !== "undefined" &&
      DeviceOrientationEvent.requestPermission &&
      (await DeviceOrientationEvent.requestPermission()) !== "granted"
    ) {
      $("note").textContent =
        "Motion access denied: drag or use WASD to look and move around.";
    }
  } catch (e) {
    console.warn(e);
  }

  if (headset) {
    try {
      await document.documentElement.requestFullscreen?.();
      await screen.orientation?.lock?.("landscape");
    } catch {
      /* desktop/iOS fallback */
    }
  }

  // Always enclosed special 3D chemistry lab (no transparent camera background)
  room.visible = true;
  vr.scene.background = new THREE.Color("#cfd8e3");
  hands.start(); // starts dual-hand webcam tracking in background if webcam is available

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
  } catch {
    /* optional */
  }

  $("start").style.display = "none";
  vr.recenter();
  scenes.experiment.setMode("vr");
  go("experiment");
  running = true;
}

function endSession(message) {
  running = false;
  scenes.experiment.leave();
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
  .then(
    () =>
      ($("tracker").textContent =
        `Dual-Hand Sensors Ready ✓ (${hands.engine})`),
  )
  .catch(
    () => ($("tracker").textContent = `Mouse / Touch / VR Controls Ready ✓`),
  );

let last = performance.now();
vr.renderer.setAnimationLoop((now) => {
  if (now - last < 10) return;
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!running) return;
  vr.updateHead(dt);
  hands.update(now);
  scenes[current].update(now / 1000, dt);
  vr.updateGaze(dt);
  vr.render();
  vr.adapt(dt);
});

if (new URLSearchParams(location.search).has("test")) {
  window.__lab = {
    vr,
    hands,
    scenes,
    get current() {
      return current;
    },
    get running() {
      return running;
    },
    lookAt(id) {
      const o = vr.selectables().find((o) => o.userData.id === id);
      if (!o) return false;
      const d = o.getWorldPosition(new THREE.Vector3()).sub(vr.head.position);
      vr.setLook(Math.atan2(-d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z)));
      return true;
    },
    lookAway() {
      vr.setLook(Math.PI, 0);
    },
    THREE,
  };
}
