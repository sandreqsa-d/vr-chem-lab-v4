// js/experiment.js — Class 10 Chemistry Lab with 6-DOF Wrist Physics, Fluid Slosh & Open-Top Beakers
import * as THREE from "../vendor/three.module.min.js";
import { panel, button, place, mesh } from "./ui.js";
import { REAGENTS, EXPERIMENTS } from "./chem.js";
import { hands } from "./hands.js";
import {
  reagentVesselModel,
  beakerModel,
  graduatedCylinderModel,
  erlenmeyerModel,
  phMonitorModel,
  simpleHandRig,
} from "./models.js";
import {
  computeWristOrientation,
  createVesselPhysics,
  stepVesselPhysics,
  getTiltAngle,
} from "./physics.js";

const BEAKER_H = 0.28;
const CAPACITY = 200;
const POUR_S = 1.85;
const VR_TABLE = new THREE.Vector3(0, 0.92, -1.5);
const SNAP = 0.28;
const UNSNAP = 0.38;
const HOLD_PRESS = 0.32;

const invisible = (w, h, d) =>
  new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );

function item(name, restY, mid, x, z, hit, onSelect) {
  const g = new THREE.Group();
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.095, 20),
    new THREE.MeshBasicMaterial({
      color: "#000000",
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  hit.position.y = mid;
  g.add(hit);
  Object.assign(hit.userData, { id: name, onSelect });
  g.userData = {
    name,
    restY,
    mid,
    home: new THREE.Vector3(x, restY, z),
    hit,
    shadow,
    phys: createVesselPhysics(restY),
  };
  g.position.copy(g.userData.home);
  return g;
}

export function createExperiment(vr, onEnd) {
  const group = new THREE.Group();
  const table = new THREE.Group();
  group.add(table);

  // Central Lab Island Table
  const bench = new THREE.Group();
  const counterTop = new THREE.Mesh(
    new THREE.BoxGeometry(2.55, 0.07, 1.12),
    new THREE.MeshStandardMaterial({
      color: "#272c36",
      roughness: 0.32,
      metalness: 0.15,
    }),
  );
  counterTop.position.set(0, -0.035, 0);

  const goldTrim = new THREE.Mesh(
    new THREE.BoxGeometry(2.56, 0.012, 1.13),
    new THREE.MeshStandardMaterial({
      color: "#a1824a",
      roughness: 0.4,
      metalness: 0.5,
    }),
  );
  goldTrim.position.set(0, -0.068, 0);

  const cabinetBase = new THREE.Mesh(
    new THREE.BoxGeometry(2.38, 0.85, 0.96),
    new THREE.MeshStandardMaterial({ color: "#f1f5f9", roughness: 0.55 }),
  );
  cabinetBase.position.set(0, -0.495, 0);

  const seamMat = new THREE.MeshStandardMaterial({
    color: "#94a3b8",
    roughness: 0.5,
  });
  const handleMat = new THREE.MeshStandardMaterial({
    color: "#475569",
    metalness: 0.7,
    roughness: 0.3,
  });
  for (let i = -2; i <= 2; i++) {
    const sx = i * 0.44;
    if (i > -2) {
      const seam = new THREE.Mesh(
        new THREE.BoxGeometry(0.008, 0.82, 0.97),
        seamMat,
      );
      seam.position.set(sx - 0.22, -0.495, 0);
      bench.add(seam);
    }
    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.014, 0.02),
      handleMat,
    );
    handle.position.set(sx, -0.18, 0.49);
    bench.add(handle);
  }
  bench.add(counterTop, goldTrim, cabinetBase);
  table.add(bench);

  // Central 250 mL Borosilicate Reaction Beaker
  const beaker = item(
    "beaker",
    0,
    0.15,
    -0.08,
    0.04,
    invisible(0.32, 0.36, 0.32),
    () => pour(),
  );
  const {
    group: glassware,
    liquid,
    meniscus,
  } = beakerModel(BEAKER_H, 0.125, CAPACITY);
  beaker.add(glassware);

  const cyl = graduatedCylinderModel();
  cyl.position.set(0.16, 0, -0.14);
  const erl = erlenmeyerModel();
  erl.position.set(0.36, 0, -0.08);
  table.add(cyl, erl);

  const phMeter = phMonitorModel();
  phMeter.group.position.set(0.76, 0, -0.14);
  phMeter.group.rotation.y = -0.22;
  table.add(phMeter.group);

  // 8 Open-Top Borosilicate Reagent Beakers & Vials
  const benchLayout = [
    ["hcl", -0.96, -0.18],
    ["naoh", -0.72, -0.18],
    ["cuso4", -0.48, -0.22],
    ["na2co3", -0.28, -0.26],
    ["h2so4", -0.88, 0.16],
    ["agno3", -0.62, 0.18],
    ["caco3", 0.64, 0.18],
    ["ind", 0.92, 0.16],
  ];

  const reagents = {};
  const items = [beaker];

  for (const [key, x, z] of benchLayout) {
    const cfg = REAGENTS[key];
    const obj = item(key, 0.09, 0.04, x, z, invisible(0.24, 0.38, 0.24), () =>
      pick(obj),
    );
    obj.add(reagentVesselModel(cfg));
    reagents[key] = obj;
    items.push(obj);
  }

  const stream = mesh(
    new THREE.CylinderGeometry(0.011, 0.014, 1, 10),
    "#38bdf8",
  );
  stream.visible = false;

  const flat = (inner, outer, color) => {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(inner, outer, 36),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    m.rotation.x = -Math.PI / 2;
    m.visible = false;
    return m;
  };
  const halo = flat(0.11, 0.145, "#fbbf24");
  const charge = flat(0.15, 0.195, "#22c55e");
  table.add(
    ...items,
    ...items.map((i) => i.userData.shadow),
    stream,
    halo,
    charge,
  );

  // ---- Reaction Particles (CO2 Gas Bubbles, Solid Precipitate, Vapor) -----
  const BUBBLE_N = 90;
  const bubbleMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.0065, 8, 8),
    new THREE.MeshPhysicalMaterial({
      color: "#ffffff",
      transparent: true,
      opacity: 0.72,
      roughness: 0.05,
    }),
    BUBBLE_N,
  );
  bubbleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const bubbleData = Array.from({ length: BUBBLE_N }, () => ({
    x: (Math.random() - 0.5) * 0.18,
    y: Math.random() * 0.16,
    z: (Math.random() - 0.5) * 0.18,
    speed: 0.08 + Math.random() * 0.14,
    phase: Math.random() * Math.PI * 2,
  }));

  const PRECIP_N = 110;
  const precipMat = new THREE.MeshStandardMaterial({
    color: "#0f766e",
    roughness: 0.65,
  });
  const precipMesh = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(0.0085, 0),
    precipMat,
    PRECIP_N,
  );
  precipMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const precipData = Array.from({ length: PRECIP_N }, (_, idx) => {
    const ang = (idx / PRECIP_N) * Math.PI * 10 + Math.random();
    const rad = Math.sqrt(Math.random()) * 0.095;
    return {
      x: Math.cos(ang) * rad,
      y: 0.015 + Math.random() * 0.025,
      z: Math.sin(ang) * rad,
      swirl: Math.random() * Math.PI * 2,
    };
  });

  const VAPOR_N = 36;
  const vaporMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.026, 8, 8),
    new THREE.MeshBasicMaterial({
      color: "#f8fafc",
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
    VAPOR_N,
  );
  vaporMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const vaporData = Array.from({ length: VAPOR_N }, () => ({
    x: (Math.random() - 0.5) * 0.12,
    y: Math.random() * 0.25,
    z: (Math.random() - 0.5) * 0.12,
    speed: 0.09 + Math.random() * 0.09,
  }));

  beaker.add(bubbleMesh, precipMesh, vaporMesh);

  // ---- Protocol Board, Error Alert & Controls ------------------------------
  const info = panel(2.25, 0.6, "#38bdf8");
  const errorBanner = panel(1.95, 0.44, "#ef4444");
  errorBanner.visible = false;

  const status = panel(0.72, 0.3, "#38bdf8");
  const main = button(
    "main",
    "",
    0.64,
    0.16,
    () => mainAction(),
    "#38bdf8",
    "#04101f",
  );
  const switchExpBtn = button(
    "switchExp",
    "Switch Reaction",
    0.56,
    0.15,
    () => switchExperiment(),
    "#ffffff",
  );
  const restart = button(
    "restart",
    "Reset Bench",
    0.48,
    0.14,
    () => reset(),
    "#ffffff",
  );
  const handsBtn = button(
    "hands",
    "",
    0.54,
    0.15,
    () => toggleHands(),
    "#ffffff",
  );

  // ---- Dual Hand Wireframe Overlays (Cyan = Left, Violet/Sky = Right) ------
  const leftHandRig = simpleHandRig("#34d399");
  const rightHandRig = simpleHandRig("#38bdf8");
  leftHandRig.group.visible = false;
  rightHandRig.group.visible = false;
  group.add(leftHandRig.group, rightHandRig.group);

  const s = {};
  let expIdx = 0;

  function setMode() {
    table.visible = true;
    table.position.copy(VR_TABLE);
    table.scale.setScalar(1);
    table.rotation.set(0, 0, 0);

    place(info, 0, 2.08, -2.05, group);
    place(errorBanner, 0, 1.72, -1.75, group);
    place(status, -0.95, 1.48, -1.62, group);
    place(handsBtn, -0.95, 1.72, -1.62, group);
    place(restart, 0.95, 1.48, -1.62, group);
    place(switchExpBtn, 0.95, 1.72, -1.62, group);
    place(main, 0, 1.66, -1.92, group);
    reset();
  }

  function currentExp() {
    return EXPERIMENTS[expIdx];
  }

  function reset() {
    Object.assign(s, {
      phase: "ready",
      stepIdx: 0,
      volumeMl: 0,
      currentColor: new THREE.Color("#38bdf8"),
      currentOpacity: 0.78,
      pHVal: 7.0,
      tempVal: 22.0,
      bubbleIntensity: 0,
      precipIntensity: 0,
      vaporIntensity: 0,
      held: null,
      heldBySide: null,
      byHand: false,
      pouring: null,
      armed: true,
      wasPinchLeft: false,
      wasPinchRight: false,
      hover: 0,
      input: null,
      offset: new THREE.Vector3(),
      liftOffset: 0.22,
      snapped: false,
      press: null,
      pressed: 0,
      errorTimer: 0,
    });

    for (const i of items) {
      i.position.copy(i.userData.home);
      i.quaternion.identity();
      i.userData.phys.velocity.set(0, 0, 0);
      i.userData.phys.grounded = true;
    }
    stream.visible = false;
    charge.visible = false;
    halo.visible = false;
    errorBanner.visible = false;
    setLiquid();
    phMeter.updateDisplay(7.0, 22.0, "READY — ADD REAGENT", "#38bdf8");
    render();
  }

  function switchExperiment() {
    expIdx = (expIdx + 1) % EXPERIMENTS.length;
    reset();
  }

  function triggerMistake(wrongKey, expectedKey) {
    const wrongName = REAGENTS[wrongKey]?.name || wrongKey;
    const expectedName = REAGENTS[expectedKey]?.name || expectedKey;
    s.errorTimer = 4.5;
    s.vaporIntensity = Math.min(1.0, s.vaporIntensity + 0.9);
    s.bubbleIntensity = Math.min(1.0, s.bubbleIntensity + 0.8);
    errorBanner.visible = true;
    errorBanner.userData.set(
      "⚠ LAB PROTOCOL ERROR — WRONG REAGENT!",
      `You selected ${wrongName} instead of ${expectedName}!\nReaction contaminated. Click "Reset Bench" or pick ${expectedName}.`,
    );
    phMeter.updateDisplay(
      s.pHVal,
      s.tempVal + 14.5,
      "ERR: CONTAMINATED",
      "#ef4444",
    );
  }

  function setLiquid() {
    const h = Math.min(1, s.volumeMl / CAPACITY) * (BEAKER_H * 0.88);
    liquid.visible = h > 0.002;
    liquid.scale.y = Math.max(h, 0.002);
    liquid.position.y = h / 2 + 0.013;
    liquid.material.color.copy(s.currentColor);
    liquid.material.opacity = s.currentOpacity;
  }

  function render() {
    const exp = currentExp();
    const step = exp.steps[s.stepIdx];

    if (s.phase === "ready") {
      const firstReagent = REAGENTS[exp.steps[0].reagent];
      info.userData.set(
        `Class 10 Protocol: ${exp.title}`,
        `${exp.equation}\nClick "Start Experiment" or pick up ${firstReagent.name} to begin.`,
      );
    } else if (s.phase === "active" && step) {
      info.userData.set(
        step.title,
        `${step.hint}\nReaction Beaker: ${Math.round(s.volumeMl)} mL  |  pH ${s.pHVal.toFixed(2)}  |  ${s.tempVal.toFixed(1)} °C`,
      );
    } else if (s.phase === "done") {
      info.userData.set(
        `✓ Experiment Complete — ${exp.title}`,
        `Final pH: ${s.pHVal.toFixed(2)} | Peak Temp: ${s.tempVal.toFixed(1)} °C | Products verified.`,
      );
    }

    main.visible = s.phase === "ready" || s.phase === "done";
    if (main.visible) {
      main.userData.setLabel(
        s.phase === "ready" ? "Start Experiment" : "Run Again",
      );
    }

    const free = !s.pouring && !hands.present;
    for (const key of Object.keys(reagents)) {
      reagents[key].userData.hit.userData.disabled = !free;
    }
    beaker.userData.hit.userData.disabled = !(
      free &&
      s.held &&
      !s.byHand &&
      s.phase === "active"
    );

    handsBtn.userData.setLabel(
      {
        off: "Dual Hands: Off",
        loading: "Hands: Starting…",
        on: "Dual Hands: On ✓",
        unavailable: "Hands: Unavailable",
      }[hands.status],
    );

    const leftTag = hands.left.present
      ? hands.left.pinch
        ? "L:PINCH"
        : "L:OPEN"
      : "L:NONE";
    const rightTag = hands.right.present
      ? hands.right.pinch
        ? "R:PINCH"
        : "R:OPEN"
      : "R:NONE";
    status.userData.set(
      "6-DOF Hand & Bench",
      hands.status === "on"
        ? `${leftTag} | ${rightTag}\nTilt wrist to pour over beaker`
        : "Drag: X/Z · Shift/Wheel: Y\nClick reagent → Click beaker",
    );
  }

  function mainAction() {
    if (s.phase === "ready") {
      s.phase = "active";
      render();
    } else if (s.phase === "done") {
      reset();
    }
  }

  function toggleHands() {
    if (hands.status === "on" || hands.status === "loading") hands.stop();
    else hands.start(vr.state.stereo);
    render();
  }

  function pick(b) {
    if (s.pouring) return;
    if (s.phase === "ready") s.phase = "active";
    const step = currentExp().steps[s.stepIdx];
    if (!step) return;

    if (b.userData.name !== step.reagent) {
      triggerMistake(b.userData.name, step.reagent);
      return;
    }

    errorBanner.visible = false;
    s.held = b;
    s.byHand = false;
    b.position.y = b.userData.restY + 0.24;
    render();
  }

  function pour() {
    if (s.pouring || !s.held || s.phase !== "active") return;
    const step = currentExp().steps[s.stepIdx];
    if (!step) return;

    if (s.held.userData.name !== step.reagent) {
      triggerMistake(s.held.userData.name, step.reagent);
      return;
    }

    const dx = s.held.position.x - beaker.position.x;
    const side = Math.abs(dx) > 0.04 ? Math.sign(dx) : -1;
    const cfg = REAGENTS[step.reagent];
    stream.material.color.set(cfg.liquidColor);
    precipMat.color.set(step.precipColor || "#0f766e");

    s.pouring = {
      t: 0,
      ml: step.ml,
      side,
      step,
      vol0: s.volumeMl,
      color0: s.currentColor.clone(),
      color1: new THREE.Color(step.liquidColor),
      op0: s.currentOpacity,
      op1: step.liquidOpacity ?? 0.8,
      ph0: s.pHVal,
      temp0: s.tempVal,
      from: s.held.position.clone(),
    };
    s.armed = false;
    render();
  }

  function finishPour() {
    const p = s.pouring;
    const vesselUsed = s.held;
    s.pouring = null;
    stream.visible = false;
    vesselUsed.quaternion.identity();
    vesselUsed.position.copy(p.from);

    s.bubbleIntensity = p.step.bubbles;
    s.precipIntensity = p.step.precipitate;
    s.vaporIntensity = p.step.vapor;
    s.pHVal = p.step.pH;
    s.tempVal = p.step.temp;

    const statusLabel =
      s.pHVal < 6.4
        ? "ACIDIC SOLUTION"
        : s.pHVal > 7.6
          ? "ALKALINE / PRECIP"
          : "NEUTRALIZED (pH 7)";
    const lcdColor =
      s.pHVal < 6.4 ? "#f87171" : s.pHVal > 7.6 ? "#38bdf8" : "#4ade80";
    phMeter.updateDisplay(s.pHVal, s.tempVal, statusLabel, lcdColor);

    s.stepIdx++;
    if (s.stepIdx >= currentExp().steps.length) {
      s.phase = "done";
    }

    if (!s.byHand || s.input === "released") {
      s.input = null;
      putDown();
    }
    s.armed = false;
    render();
  }

  function putDown() {
    const it = s.held;
    if (!it) return;
    s.held = null;
    s.heldBySide = null;
    if (!s.byHand) {
      it.position.copy(it.userData.home);
      it.quaternion.identity();
      return;
    }
    s.byHand = false;
  }

  // ---- 6-DOF Hand Spatial Mapping & Raycasting -----------------------------
  const ray = new THREE.Raycaster(),
    tmp = new THREE.Vector3(),
    dir = new THREE.Vector3();
  const benchPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  function handDir(x, y) {
    const gain = 1.35;
    return dir
      .set(
        (x - 0.5) * 2 * hands.tanX() * gain,
        -(y - 0.5) * 2 * hands.tanY() * gain,
        -1,
      )
      .normalize()
      .applyQuaternion(vr.head.quaternion);
  }

  function handWorldPoint(x, y, depth, out) {
    const d = handDir(x, y);
    const targetZ = VR_TABLE.z + 0.35 - depth * 0.75;
    const t =
      Math.abs(d.z) > 0.12
        ? THREE.MathUtils.clamp((targetZ - vr.head.position.z) / d.z, 0.55, 2.5)
        : 1.45;
    return out.copy(d).multiplyScalar(t).add(vr.head.position);
  }

  function rayToTablePlane(d, planeY, out) {
    table.updateMatrixWorld();
    const worldY = VR_TABLE.y + planeY;
    benchPlane.constant = -worldY;
    ray.set(vr.head.position, d);
    if (!ray.ray.intersectPlane(benchPlane, out)) {
      const t =
        Math.abs(d.z) > 0.15
          ? THREE.MathUtils.clamp(
              (VR_TABLE.z - vr.head.position.z) / d.z,
              0.5,
              2.6,
            )
          : 1.5;
      out.copy(d).multiplyScalar(t).add(vr.head.position);
    }
    return table.worldToLocal(out);
  }

  function itemAt(d) {
    let best = null,
      bestA = Infinity;
    table.updateMatrixWorld();
    for (const it of items) {
      table
        .localToWorld(
          tmp.copy(it.position).setY(it.position.y + it.userData.mid),
        )
        .sub(vr.head.position);
      const a = d.angleTo(tmp);
      const reach = Math.atan(0.17 / tmp.length()) + 0.04;
      if (a < reach && a < bestA) {
        best = it;
        bestA = a;
      }
    }
    return best;
  }

  function grab(it, d, input, side = "Right", handDepth = 0.5) {
    if (s.held && s.held !== it) putDown();
    if (s.phase === "ready") s.phase = "active";
    s.liftOffset = Math.max(0.18, it.position.y - it.userData.restY + 0.18);

    if (input === "hand") {
      const slot = side === "Left" ? hands.left : hands.right;
      handWorldPoint(slot.x, slot.y, handDepth, tmp);
      table.updateMatrixWorld();
      table.worldToLocal(tmp);
      s.offset.copy(it.position).sub(tmp);
    } else {
      rayToTablePlane(d, it.userData.restY + s.liftOffset, tmp);
      s.offset.set(it.position.x - tmp.x, 0, it.position.z - tmp.z);
    }

    s.held = it;
    s.heldBySide = side;
    s.byHand = true;
    s.input = input;
    s.hover = 0;
    s.snapped = false;
    s.armed =
      Math.hypot(
        it.position.x - beaker.position.x,
        it.position.z - beaker.position.z,
      ) > SNAP;
    render();
  }

  function letGo() {
    charge.visible = false;
    s.snapped = false;
    putDown();
    render();
  }

  // Per-frame desired targets for physics step
  const desiredTargets = new Map();
  const desiredQuats = new Map();

  function evaluateHeldTarget(targetTablePos, wristQuat, dt) {
    const it = s.held;
    const u = it.userData;
    const bp = beaker.position;
    const x = THREE.MathUtils.clamp(targetTablePos.x, -1.18, 1.18);
    const z = THREE.MathUtils.clamp(targetTablePos.z, -0.48, 0.48);
    const y = THREE.MathUtils.clamp(targetTablePos.y, u.restY, 0.9);

    const pourable = it !== beaker;
    const gap = Math.hypot(x - bp.x, z - bp.z);
    const near =
      pourable && gap < (s.snapped ? UNSNAP : SNAP) && y > bp.y + 0.12;

    if (pourable && !near && gap > SNAP) {
      s.armed = true;
      s.hover = 0;
    }

    const step = currentExp().steps[s.stepIdx];
    const isRightReagent = step && it.userData.name === step.reagent;
    s.snapped = near && s.armed && isRightReagent;

    if (near && s.armed && !isRightReagent && step) {
      s.armed = false;
      triggerMistake(it.userData.name, step.reagent);
    }

    charge.visible = s.snapped;
    if (!s.snapped) {
      desiredTargets.set(it, new THREE.Vector3(x, y, z));
      desiredQuats.set(it, wristQuat.clone());
      return;
    }

    const side = x < bp.x ? -1 : 1;
    desiredTargets.set(
      it,
      new THREE.Vector3(bp.x + side * 0.145, bp.y + BEAKER_H + 0.14, bp.z),
    );

    // Combine user wrist tilt with gentle pour-ready orientation
    const pourGuide = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0, 0, side * 0.72),
    );
    const blended = wristQuat.clone().slerp(pourGuide, 0.55);
    desiredQuats.set(it, blended);

    // Pour triggers either by holding steady over beaker OR tilting wrist past 48 deg (0.84 rad)
    const wristTilt = getTiltAngle(it);
    s.hover += wristTilt > 0.84 ? dt * 2.2 : dt;
    charge.position.set(bp.x, bp.y + BEAKER_H + 0.02, bp.z);
    charge.scale.setScalar(1.5 - Math.min(1, s.hover / 0.55) * 0.7);
    if (s.hover >= 0.55) {
      s.hover = 0;
      charge.visible = false;
      pour();
    }
  }

  function buttonAt(d) {
    ray.set(vr.head.position, d);
    vr.scene.updateMatrixWorld();
    return (
      ray.intersectObjects(
        vr.selectables().filter((o) => o.geometry.type === "PlaneGeometry"),
        false,
      )[0]?.object ?? null
    );
  }

  const worldHandPts = Array.from({ length: 21 }, () => new THREE.Vector3());

  function updateSingleHand(slot, rig, wasPinchKey, dt) {
    rig.group.visible = slot.present;
    if (!slot.present) {
      if (
        s.byHand &&
        s.held &&
        s.input === "hand" &&
        s.heldBySide === slot.side &&
        !s.pouring
      ) {
        letGo();
      }
      s[wasPinchKey] = false;
      return null;
    }

    slot.points.forEach((p, idx) => {
      handWorldPoint(p.x, p.y, slot.depth, worldHandPts[idx]);
      worldHandPts[idx].z -= (p.z || 0) * 0.22;
    });
    rig.updateFromPoints(worldHandPts, slot.pinch, vr.head.position);

    const d = handDir(slot.x, slot.y);
    const started = slot.pinch && !s[wasPinchKey];
    s[wasPinchKey] = slot.pinch;

    if (s.pouring) return null;

    if (started) {
      const it = itemAt(d);
      if (it) grab(it, d.clone(), "hand", slot.side, slot.depth);
      else {
        const b = buttonAt(d);
        if (b) {
          s.press = b;
          s.pressed = 0;
        }
      }
    }

    if (s.press && slot.pinch) {
      if (buttonAt(d) === s.press) {
        s.press.scale.setScalar(
          1 + 0.14 * Math.min(1, (s.pressed += dt) / HOLD_PRESS),
        );
        if (s.pressed >= HOLD_PRESS) {
          const b = s.press;
          s.press = null;
          b.scale.setScalar(1);
          b.userData.onSelect();
        }
      } else {
        s.press.scale.setScalar(1);
        s.press = null;
      }
    }

    if (
      s.held &&
      s.byHand &&
      s.input === "hand" &&
      s.heldBySide === slot.side
    ) {
      if (!slot.pinch) {
        letGo();
      } else {
        // Full 6-DOF wrist pitch, yaw & roll from hand landmarks
        const wrist = computeWristOrientation(
          slot.points,
          slot.side === "Left",
        );
        handWorldPoint(slot.x, slot.y, slot.depth, tmp);
        table.updateMatrixWorld();
        table.worldToLocal(tmp).add(s.offset);
        evaluateHeldTarget(tmp, wrist.quaternion, dt);
      }
    }

    return s.held || !slot.present ? null : itemAt(d);
  }

  let lastStatus = "";
  function handInput(dt) {
    const key = `${hands.status}${hands.left.present}${hands.left.pinch}${hands.right.present}${hands.right.pinch}`;
    if (key !== lastStatus) {
      lastStatus = key;
      render();
    }

    const hLeft = updateSingleHand(hands.left, leftHandRig, "wasPinchLeft", dt);
    const hRight = updateSingleHand(
      hands.right,
      rightHandRig,
      "wasPinchRight",
      dt,
    );
    return hRight || hLeft;
  }

  // ---- Desktop / Touch 3D Drag Controls ------------------------------------
  let touching = null;
  let shiftHeld = false;
  addEventListener("keydown", (e) => {
    if (e.key === "Shift") shiftHeld = true;
  });
  addEventListener("keyup", (e) => {
    if (e.key === "Shift") shiftHeld = false;
  });
  addEventListener(
    "wheel",
    (e) => {
      if (s.held && s.byHand && s.input === "touch") {
        s.liftOffset = THREE.MathUtils.clamp(
          s.liftOffset - Math.sign(e.deltaY) * 0.06,
          0.02,
          0.75,
        );
      }
    },
    { passive: true },
  );

  function touchDir(p) {
    ray.setFromCamera(p, vr.head);
    return ray.ray.direction.clone();
  }

  const touch = {
    down(p) {
      if (!group.visible || s.pouring || (s.held && s.byHand)) return false;
      vr.head.updateMatrixWorld();
      if (buttonAt(touchDir(p))) return false;
      const it = itemAt(touchDir(p));
      if (!it) return false;
      touching = {
        it,
        start: p.clone(),
        now: p.clone(),
        lastY: p.y,
        dragging: false,
      };
      return true;
    },
    move(p) {
      if (!touching) return;
      if (shiftHeld) {
        s.liftOffset = THREE.MathUtils.clamp(
          s.liftOffset + (p.y - touching.lastY) * 0.85,
          0.02,
          0.75,
        );
      }
      touching.lastY = p.y;
      touching.now.copy(p);
      if (
        !touching.dragging &&
        p.distanceTo(touching.start) > 0.025 &&
        !s.pouring
      ) {
        touching.dragging = true;
        grab(touching.it, touchDir(touching.start), "touch", "Mouse");
      }
    },
    up(cancelled) {
      const t = touching;
      touching = null;
      if (!t) return;
      if (t.dragging) {
        if (!s.pouring && s.held === t.it) letGo();
        else if (s.pouring) s.input = "released";
      } else if (!cancelled && !t.it.userData.hit.userData.disabled) {
        t.it.userData.hit.userData.onSelect();
      }
    },
  };

  // ---- Frame Animation -----------------------------------------------------
  const pMat = new THREE.Matrix4(),
    pPos = new THREE.Vector3(),
    pQuat = new THREE.Quaternion(),
    pScale = new THREE.Vector3();

  function updateParticles(t, dt) {
    const liqTop = Math.max(0.03, liquid.scale.y);

    for (let i = 0; i < BUBBLE_N; i++) {
      const b = bubbleData[i];
      if (s.bubbleIntensity <= 0.01 || s.volumeMl < 5) {
        pScale.setScalar(0);
      } else {
        b.y += b.speed * (0.4 + s.bubbleIntensity * 1.4) * dt;
        if (b.y > liqTop) b.y = 0.01;
        const wob = Math.sin(t * 6 + b.phase) * 0.006;
        pPos.set(b.x + wob, b.y + 0.01, b.z + wob);
        const sc = (0.5 + 0.7 * Math.sin(t * 8 + b.phase)) * s.bubbleIntensity;
        pScale.setScalar(sc);
      }
      pMat.compose(pPos, pQuat, pScale);
      bubbleMesh.setMatrixAt(i, pMat);
    }
    bubbleMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < PRECIP_N; i++) {
      const pr = precipData[i];
      if (s.precipIntensity <= 0.01 || s.volumeMl < 5) {
        pScale.setScalar(0);
      } else {
        pr.swirl += dt * (0.6 + s.bubbleIntensity * 2.5);
        const swirlLift =
          s.bubbleIntensity * 0.035 * Math.abs(Math.sin(pr.swirl));
        pPos.set(
          pr.x * Math.cos(pr.swirl * 0.2) - pr.z * Math.sin(pr.swirl * 0.2),
          pr.y + swirlLift,
          pr.x * Math.sin(pr.swirl * 0.2) + pr.z * Math.cos(pr.swirl * 0.2),
        );
        pScale.setScalar(s.precipIntensity * 1.15);
      }
      pMat.compose(pPos, pQuat, pScale);
      precipMesh.setMatrixAt(i, pMat);
    }
    precipMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < VAPOR_N; i++) {
      const v = vaporData[i];
      if (s.vaporIntensity <= 0.01) {
        pScale.setScalar(0);
      } else {
        v.y += v.speed * dt;
        if (v.y > 0.34) v.y = 0.02;
        const spread = 1 + v.y * 2.4;
        pPos.set(v.x * spread, BEAKER_H - 0.03 + v.y, v.z * spread);
        const fade = (1 - v.y / 0.34) * s.vaporIntensity * 1.3;
        pScale.setScalar(Math.max(0, fade));
      }
      pMat.compose(pPos, pQuat, pScale);
      vaporMesh.setMatrixAt(i, pMat);
    }
    vaporMesh.instanceMatrix.needsUpdate = true;
  }

  function update(t, dt) {
    desiredTargets.clear();
    desiredQuats.clear();

    const hovered = handInput(dt);
    if (
      touching?.dragging &&
      s.held === touching.it &&
      s.input === "touch" &&
      !s.pouring
    ) {
      const planeY = touching.it.userData.restY + s.liftOffset;
      rayToTablePlane(touchDir(touching.now), planeY, tmp);
      tmp.x += s.offset.x;
      tmp.z += s.offset.z;
      tmp.y = planeY;

      const gap = Math.hypot(
        tmp.x - beaker.position.x,
        tmp.z - beaker.position.z,
      );
      const tiltHint = THREE.MathUtils.clamp(1 - gap / 0.55, 0, 1) * 0.48;
      const side = tmp.x < beaker.position.x ? -1 : 1;
      const mouseQuat = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(0, 0, side * tiltHint),
      );
      evaluateHeldTarget(tmp, mouseQuat, dt);
    }

    // Step rigid-body & liquid slosh physics for all vessels on the bench
    for (const it of items) {
      const isHeld = s.held === it && s.byHand && !s.pouring;
      const tPos = desiredTargets.get(it) || it.position;
      const tQuat = desiredQuats.get(it) || new THREE.Quaternion();
      stepVesselPhysics(it, it.userData.phys, tPos, tQuat, isHeld, dt);
      it.userData.shadow.position.set(it.position.x, 0.002, it.position.z);
    }

    // Apply liquid slosh tilt to central beaker meniscus
    const bPhys = beaker.userData.phys;
    meniscus.rotation.x = -Math.PI / 2 + bPhys.sloshAngle.x;
    meniscus.rotation.y = bPhys.sloshAngle.y;

    if (s.errorTimer > 0) {
      s.errorTimer -= dt;
      if (s.errorTimer <= 0) errorBanner.visible = false;
    }

    halo.visible = !!hovered && !s.pouring;
    if (halo.visible)
      halo.position.set(hovered.position.x, 0.005, hovered.position.z);

    updateParticles(t, dt);

    const p = s.pouring;
    if (!p) return;

    p.t = Math.min(1, p.t + dt / POUR_S);
    const b = s.held;
    const go = Math.min(1, p.t / 0.24);
    const bp = beaker.position;

    b.position.lerpVectors(
      p.from,
      tmp.set(bp.x + p.side * 0.145, bp.y + BEAKER_H + 0.14, bp.z),
      go,
    );
    b.rotation.set(0, 0, p.side * 1.88 * go);

    const f = THREE.MathUtils.clamp((p.t - 0.22) / 0.72, 0, 1);
    s.volumeMl = p.vol0 + p.ml * f;
    s.currentColor.lerpColors(p.color0, p.color1, f);
    s.currentOpacity = THREE.MathUtils.lerp(p.op0, p.op1, f);
    s.pHVal = THREE.MathUtils.lerp(p.ph0, p.step.pH, f);
    s.tempVal = THREE.MathUtils.lerp(p.temp0, p.step.temp, f);
    s.bubbleIntensity = Math.max(s.bubbleIntensity, p.step.bubbles * f);
    s.precipIntensity = Math.max(s.precipIntensity, p.step.precipitate * f);
    s.vaporIntensity = Math.max(s.vaporIntensity, p.step.vapor * f);

    stream.visible = p.t > 0.22 && p.t < 0.94;
    const topY = b.position.y - 0.03;
    const bottomY = bp.y + liquid.position.y + liquid.scale.y / 2;
    stream.scale.y = Math.max(0.01, topY - bottomY);
    stream.position.set(bp.x + p.side * 0.015, (topY + bottomY) / 2, bp.z);

    setLiquid();
    if ((p.drawn = (p.drawn || 0) + dt) > 0.1) {
      p.drawn = 0;
      phMeter.updateDisplay(s.pHVal, s.tempVal, "REACTING…", "#fbbf24");
    }

    if (p.t >= 1) finishPour();
  }

  function leave() {}

  setMode();
  vr.touch = touch;

  return {
    group,
    table,
    items,
    state: s,
    placing: { on: false },
    enter() {
      render();
    },
    update,
    reset,
    setMode,
    confirmPlace() {},
    leave,
  };
}
