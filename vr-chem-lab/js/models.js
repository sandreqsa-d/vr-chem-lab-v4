// Realistic borosilicate glassware, reagent bottles, dropper vials, powder jars,
// benchtop digital pH meter with LCD readout, and articulated gloved chemist hands with lab coat sleeves.
import * as THREE from '../vendor/three.module.min.js';

const SEG = 28;

function glassMat(tint = '#e0f2fe', opacity = 0.28) {
  return new THREE.MeshPhysicalMaterial({
    color: tint,
    transparent: true,
    opacity,
    roughness: 0.08,
    metalness: 0.02,
    ior: 1.47,
    reflectivity: 0.9,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    side: THREE.DoubleSide,
    depthWrite: false
  });
}

function printed(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function wrapLabel(radius, height, arc, texture, extra = {}) {
  return new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, height, SEG, 1, true, -arc / 2, arc),
    new THREE.MeshBasicMaterial({ map: texture, ...extra })
  );
}

/** Realistic glass reagent bottle with internal liquid, shoulder, neck, cap, and hazard/formula label. */
export function bottleModel(color, formula, word, liquidColor = color, kind = 'bottle') {
  const g = new THREE.Group();

  if (kind === 'dropper') {
    // Small amber/cobalt dropper vial
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.048, 0.14, SEG),
      glassMat('#93c5fd', 0.42)
    );
    body.position.y = -0.04;
    const fill = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.095, SEG),
      new THREE.MeshStandardMaterial({ color: liquidColor, roughness: 0.2 })
    );
    fill.position.y = -0.058;
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.036, 0.03, SEG),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4 })
    );
    collar.position.y = 0.045;
    const bulb = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.022, 0.055, SEG),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.6 })
    );
    bulb.position.y = 0.085;
    const label = wrapLabel(0.0495, 0.085, 2.3, printed(256, 160, (c, w, h) => {
      c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
      c.fillStyle = color; c.fillRect(0, 0, w, 18); c.fillRect(0, h - 18, w, 18);
      c.fillStyle = '#0f172a'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '900 44px system-ui,sans-serif'; c.fillText(formula, w / 2, 66);
      c.font = '700 24px system-ui,sans-serif'; c.fillText(word, w / 2, 114);
    }));
    label.position.y = -0.04;
    g.add(fill, body, collar, bulb, label);
    return g;
  }

  if (kind === 'jar') {
    // Wide-mouth reagent powder jar
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.078, 0.078, 0.17, SEG),
      glassMat('#f1f5f9', 0.36)
    );
    body.position.y = -0.025;
    const powder = new THREE.Mesh(
      new THREE.CylinderGeometry(0.071, 0.071, 0.105, SEG),
      new THREE.MeshStandardMaterial({ color: liquidColor, roughness: 0.85 })
    );
    powder.position.y = -0.052;
    const lid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.082, 0.036, SEG),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45 })
    );
    lid.position.y = 0.076;
    const label = wrapLabel(0.0795, 0.105, 2.2, printed(384, 200, (c, w, h) => {
      c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#475569'; c.fillRect(0, 0, w, 20); c.fillRect(0, h - 20, w, 20);
      c.fillStyle = '#0f172a'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '900 66px system-ui,sans-serif'; c.fillText(formula, w / 2, 82);
      c.font = '700 32px system-ui,sans-serif'; c.fillText(word, w / 2, 146);
    }));
    label.position.y = -0.025;
    g.add(powder, body, lid, label);
    return g;
  }

  // Standard borosilicate glass reagent bottle with internal liquid column
  const pts = [
    [0, -0.11], [0.074, -0.11], [0.082, -0.095], [0.082, 0.068],
    [0.072, 0.098], [0.036, 0.124], [0.032, 0.165], [0.038, 0.172]
  ].map(([r, y]) => new THREE.Vector2(r, y));

  const shell = new THREE.Mesh(new THREE.LatheGeometry(pts, SEG), glassMat('#e0f2fe', 0.34));
  shell.renderOrder = 3;

  const liquid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.073, 0.073, 0.145, SEG),
    new THREE.MeshPhysicalMaterial({
      color: liquidColor,
      transparent: true,
      opacity: 0.78,
      roughness: 0.12,
      transmission: 0.25
    })
  );
  liquid.position.y = -0.028;

  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.039, 0.039, 0.036, SEG),
    new THREE.MeshStandardMaterial({ color, roughness: 0.35 })
  );
  cap.position.y = 0.184;

  const label = wrapLabel(0.0838, 0.118, 2.25, printed(512, 256, (c, w, h) => {
    c.fillStyle = '#f8fafc'; c.fillRect(0, 0, w, h);
    c.fillStyle = color; c.fillRect(0, 0, w, 26); c.fillRect(0, h - 26, w, 26);
    c.strokeStyle = '#cbd5e1'; c.lineWidth = 4; c.strokeRect(2, 2, w - 4, h - 4);
    c.fillStyle = '#0f172a'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '900 98px system-ui,sans-serif'; c.fillText(formula, w / 2, 102);
    c.font = '800 44px system-ui,sans-serif'; c.fillStyle = '#334155'; c.fillText(word, w / 2, 186);
  }));
  label.position.y = -0.015;

  g.add(liquid, shell, cap, label);
  return g;
}

/** Realistic graduated borosilicate beaker with flared pouring lip & volumetric markings. */
export function beakerModel(height, radius, capacity) {
  const g = new THREE.Group();

  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.02, radius, height, SEG, 1, true),
    glassMat('#e0f2fe', 0.26)
  );
  wall.position.y = height / 2;
  wall.renderOrder = 3;

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 1.02, 0.006, 10, SEG * 2),
    glassMat('#ffffff', 0.55)
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = height;

  const floor = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 1.02, 0.014, SEG),
    glassMat('#bae6fd', 0.48)
  );
  floor.position.y = 0.007;

  const marks = wrapLabel(radius * 1.024, height * 0.92, 1.65, printed(320, 440, (c, w, h) => {
    c.strokeStyle = 'rgba(255,255,255,0.92)';
    c.fillStyle = 'rgba(255,255,255,0.95)';
    c.lineWidth = 5;
    c.font = '800 32px system-ui,sans-serif';
    for (let ml = 20; ml <= capacity; ml += 20) {
      const y = h * (1 - ml / capacity);
      const major = ml % 40 === 0;
      c.beginPath();
      c.moveTo(42, y);
      c.lineTo(major ? 115 : 86, y);
      c.stroke();
      if (major) c.fillText(`${ml}`, 128, y + 11);
    }
    c.font = '700 26px system-ui,sans-serif';
    c.fillText(`${capacity} mL`, 128, 34);
    c.fillText('BORO 3.3', 128, 66);
  }), { transparent: true, depthWrite: false });
  marks.position.y = height * 0.48;
  marks.renderOrder = 4;

  const liquid = new THREE.Mesh(
    new THREE.CylinderGeometry(radius - 0.008, radius - 0.008, 1, SEG),
    new THREE.MeshPhysicalMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.84,
      roughness: 0.1,
      clearcoat: 0.8
    })
  );

  // Top meniscus sheen disc
  const meniscus = new THREE.Mesh(
    new THREE.CircleGeometry(radius - 0.008, SEG),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.25, side: THREE.DoubleSide })
  );
  meniscus.rotation.x = -Math.PI / 2;
  meniscus.position.y = 0.5;
  liquid.add(meniscus);

  g.add(floor, liquid, wall, marks, rim);
  return { group: g, liquid };
}

/** Decorative tall 100 mL Graduated Cylinder & 250 mL Erlenmeyer Flask matching reference photos. */
export function graduatedCylinderModel() {
  const g = new THREE.Group();
  const h = 0.42, r = 0.036;
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.074, 0.016, 6),
    glassMat('#bae6fd', 0.48)
  );
  base.position.y = 0.008;
  const tube = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r, h, SEG, 1, true),
    glassMat('#e0f2fe', 0.28)
  );
  tube.position.y = h / 2 + 0.012;
  const marks = wrapLabel(r + 0.001, h * 0.9, 1.8, printed(220, 420, (c, w, h2) => {
    c.strokeStyle = '#1e293b'; c.fillStyle = '#1e293b'; c.lineWidth = 4;
    c.font = '800 28px system-ui,sans-serif';
    for (let ml = 20; ml <= 100; ml += 20) {
      const y = h2 * (1 - ml / 100);
      c.beginPath(); c.moveTo(30, y); c.lineTo(80, y); c.stroke();
      c.fillText(`${ml}`, 90, y + 10);
    }
  }), { transparent: true, depthWrite: false });
  marks.position.y = h / 2 + 0.012;
  g.add(base, tube, marks);
  return g;
}

export function erlenmeyerModel() {
  const g = new THREE.Group();
  const pts = [
    [0, 0], [0.115, 0], [0.122, 0.02], [0.044, 0.25], [0.044, 0.34], [0.052, 0.355]
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const flask = new THREE.Mesh(new THREE.LatheGeometry(pts, SEG), glassMat('#e0f2fe', 0.28));
  const badge = new THREE.Mesh(
    new THREE.PlaneGeometry(0.085, 0.075),
    new THREE.MeshBasicMaterial({
      map: printed(180, 160, (c, w, h) => {
        c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillRect(0, 0, w, h);
        c.strokeStyle = '#64748b'; c.lineWidth = 6; c.strokeRect(4, 4, w - 8, h - 8);
        c.fillStyle = '#0f172a'; c.font = '800 38px system-ui,sans-serif';
        c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('250 mL', w / 2, h / 2);
      }),
      transparent: true
    })
  );
  badge.position.set(0, 0.125, 0.086);
  badge.rotation.x = -0.31;
  g.add(flask, badge);
  return g;
}

/** Prominent Benchtop Digital pH & Temperature Monitor with probe arm and live LCD screen. */
export function phMonitorModel() {
  const g = new THREE.Group();

  // Base housing angled toward the user
  const chassis = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.14, 0.22),
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.2 })
  );
  chassis.position.y = 0.07;
  chassis.castShadow = true;

  // Front bezel
  const bezel = new THREE.Mesh(
    new THREE.BoxGeometry(0.30, 0.115, 0.02),
    new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.25 })
  );
  bezel.position.set(0, 0.075, 0.108);
  bezel.rotation.x = -0.22;

  // High-contrast emissive LCD screen
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 220;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.27, 0.095),
    new THREE.MeshBasicMaterial({ map: tex })
  );
  screen.position.set(0, 0.076, 0.12);
  screen.rotation.x = -0.22;

  // Stainless steel electrode stand & sensor probe
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.008, 0.46, 12),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.85, roughness: 0.2 })
  );
  mast.position.set(-0.13, 0.23, -0.05);

  const arm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.006, 0.006, 0.24, 12),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.85, roughness: 0.2 })
  );
  arm.rotation.z = Math.PI / 2;
  arm.position.set(-0.23, 0.43, -0.05);

  const probe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.011, 0.009, 0.24, 14),
    new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.2, metalness: 0.4 })
  );
  probe.position.set(-0.33, 0.32, -0.05);

  function updateDisplay(phVal, tempVal, statusText, accent = '#38bdf8') {
    ctx.fillStyle = '#04121f';
    ctx.fillRect(0, 0, 512, 220);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 504, 212);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 22px system-ui,sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('DIGITAL pH / TEMP METER', 22, 34);

    ctx.fillStyle = accent;
    ctx.font = '900 84px monospace';
    ctx.fillText(`pH ${phVal.toFixed(2)}`, 22, 124);

    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 32px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${tempVal.toFixed(1)}°C`, 488, 92);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '800 28px system-ui,sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(statusText, 24, 186);

    tex.needsUpdate = true;
  }

  updateDisplay(7.00, 22.0, 'READY — STANDBY', '#38bdf8');
  g.add(chassis, bezel, screen, mast, arm, probe);
  return { group: g, updateDisplay };
}

/** Articulated Doctor / Chemist Hand with Nitrile Glove and White Lab Coat Sleeve. */
export function doctorHandRig() {
  const g = new THREE.Group();

  const gloveMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8', // medical blue nitrile glove
    roughness: 0.38,
    metalness: 0.05
  });
  const coatMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc', // crisp white doctor/chemist lab coat
    roughness: 0.72
  });
  const cuffTrimMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.6
  });

  // Palm block
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.024, 0.085), gloveMat);
  palm.castShadow = true;
  g.add(palm);

  // Wrist & White Lab Coat Forearm Sleeve extending backward (+Z in local hand space)
  const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.035, 0.055, 16), gloveMat);
  wrist.rotation.x = Math.PI / 2;
  wrist.position.set(0, -0.002, 0.065);
  g.add(wrist);

  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.042, 0.025, 18), cuffTrimMat);
  cuff.rotation.x = Math.PI / 2;
  cuff.position.set(0, 0, 0.098);
  g.add(cuff);

  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.044, 0.28, 18), coatMat);
  sleeve.rotation.x = Math.PI / 2;
  sleeve.position.set(0, 0.004, 0.245);
  sleeve.castShadow = true;
  g.add(sleeve);

  // 21 landmark joint spheres (subtle glove knuckles) + 5 articulated fingers
  const joints = Array.from({ length: 21 }, (_, idx) => {
    const r = idx === 4 || idx === 8 ? 0.011 : 0.0085;
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 10), gloveMat);
    g.add(m);
    return m;
  });

  const BONE_PAIRS = [
    [0,1],[1,2],[2,3],[3,4],
    [0,5],[5,6],[6,7],[7,8],
    [5,9],[9,10],[10,11],[11,12],
    [9,13],[13,14],[14,15],[15,16],
    [13,17],[17,18],[18,19],[19,20],[0,17]
  ];
  const segments = BONE_PAIRS.map(() => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0085, 1, 10), gloveMat);
    g.add(m);
    return m;
  });

  const upVec = new THREE.Vector3(0, 1, 0);
  const diffVec = new THREE.Vector3();
  const midVec = new THREE.Vector3();

  function updateFromPoints(worldPts, pinchActive) {
    gloveMat.color.set(pinchActive ? '#0ea5e9' : '#38bdf8');
    for (let i = 0; i < 21; i++) {
      joints[i].position.copy(worldPts[i]);
    }
    BONE_PAIRS.forEach(([a, b], idx) => {
      const pa = worldPts[a], pb = worldPts[b];
      diffVec.subVectors(pb, pa);
      const len = diffVec.length();
      const seg = segments[idx];
      if (len < 0.0005) {
        seg.visible = false;
        return;
      }
      seg.visible = true;
      midVec.addVectors(pa, pb).multiplyScalar(0.5);
      seg.position.copy(midVec);
      seg.scale.set(1, len, 1);
      seg.quaternion.setFromUnitVectors(upVec, diffVec.normalize());
    });

    // Orient palm & white lab-coat sleeve from wrist (0) toward middle knuckle (9)
    const wristPt = worldPts[0];
    const midKnuckle = worldPts[9];
    diffVec.subVectors(wristPt, midKnuckle).normalize(); // points backward along forearm
    palm.position.lerpVectors(wristPt, midKnuckle, 0.55);
    palm.lookAt(midKnuckle);

    wrist.position.copy(wristPt).addScaledVector(diffVec, 0.028);
    wrist.quaternion.setFromUnitVectors(upVec, diffVec);

    cuff.position.copy(wristPt).addScaledVector(diffVec, 0.062);
    cuff.quaternion.setFromUnitVectors(upVec, diffVec);

    sleeve.position.copy(wristPt).addScaledVector(diffVec, 0.205);
    sleeve.quaternion.setFromUnitVectors(upVec, diffVec);
  }

  return { group: g, updateFromPoints };
}