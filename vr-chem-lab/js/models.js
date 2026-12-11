// js/models.js — Physical Open-Top Borosilicate Beakers, Authentic Substances, pH Meter & Hand Overlay
import * as THREE from '../vendor/three.module.min.js';

const SEG = 32;

function boroGlassMat(opacity = 0.24) {
  return new THREE.MeshPhysicalMaterial({
    color: '#e6f4ff',
    transparent: true,
    opacity,
    roughness: 0.06,
    metalness: 0.0,
    ior: 1.47,
    reflectivity: 0.95,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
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

/**
 * Builds an open-top double-walled borosilicate beaker with rolled pouring rim,
 * volumetric mL ticks, chemical identification label, and realistic liquid/powder fill.
 */
export function reagentVesselModel(cfg) {
  const g = new THREE.Group();

  if (cfg.kind === 'dropper') {
    // Open-collar amber/clear glass pipette dropper vial
    const pts = [
      [0, -0.09], [0.038, -0.09], [0.042, -0.08], [0.042, 0.02],
      [0.024, 0.045], [0.024, 0.07], [0.028, 0.075]
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const glass = new THREE.Mesh(new THREE.LatheGeometry(pts, SEG), boroGlassMat(0.32));
    glass.renderOrder = 3;

    const liquid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.037, 0.037, 0.085, SEG),
      new THREE.MeshPhysicalMaterial({
        color: cfg.liquidColor,
        transparent: true,
        opacity: cfg.liquidOpacity,
        roughness: 0.1
      })
    );
    liquid.position.y = -0.038;

    const pipetteBulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 16, 16),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.65 })
    );
    pipetteBulb.scale.set(1, 1.45, 1);
    pipetteBulb.position.y = 0.095;

    const label = wrapLabel(0.0435, 0.075, 2.4, printed(280, 160, (c, w, h) => {
      c.fillStyle = 'rgba(255,255,255,0.92)'; c.fillRect(0, 0, w, h);
      c.fillStyle = cfg.badgeColor; c.fillRect(0, 0, w, 16);
      c.fillStyle = '#0f172a'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '900 44px system-ui,sans-serif'; c.fillText(cfg.formula, w / 2, 68);
      c.font = '700 22px system-ui,sans-serif'; c.fillText(cfg.word, w / 2, 118);
    }));
    label.position.y = -0.032;

    g.add(liquid, glass, pipetteBulb, label);
    return g;
  }

  // Open-top Low-Form Griffin Beaker (100 mL) for all liquid & powder reagents
  const h = 0.185;
  const rBottom = 0.064;
  const rTop = 0.068;
  const wallThick = 0.004;

  // Double-walled lathe profile: outer base -> outer wall -> flared pouring rim -> inner wall -> inner floor
  const profile = [
    [0, -0.09],
    [rBottom, -0.09],
    [rTop, -0.09 + h],
    [rTop + 0.006, -0.09 + h + 0.006],
    [rTop - wallThick, -0.09 + h + 0.004],
    [rBottom - wallThick, -0.09 + 0.01],
    [0, -0.09 + 0.01]
  ].map(([r, y]) => new THREE.Vector2(r, y));

  const glassBody = new THREE.Mesh(new THREE.LatheGeometry(profile, SEG), boroGlassMat(0.28));
  glassBody.renderOrder = 3;

  // Realistic internal substance (liquid with meniscus OR granular powder mound)
  const fillH = cfg.kind === 'powder' ? 0.085 : 0.115;
  const substanceMat = cfg.kind === 'powder'
    ? new THREE.MeshStandardMaterial({ color: cfg.liquidColor, roughness: 0.92, metalness: 0.02 })
    : new THREE.MeshPhysicalMaterial({
        color: cfg.liquidColor,
        transparent: true,
        opacity: cfg.liquidOpacity,
        roughness: 0.08,
        ior: 1.34,
        clearcoat: 0.9
      });

  const substance = new THREE.Mesh(
    new THREE.CylinderGeometry(rTop - wallThick - 0.002, rBottom - wallThick - 0.002, fillH, SEG),
    substanceMat
  );
  substance.position.y = -0.09 + 0.011 + fillH / 2;

  // Top meniscus or crystalline powder surface
  const topDisc = new THREE.Mesh(
    new THREE.CircleGeometry(rTop - wallThick - 0.002, SEG),
    cfg.kind === 'powder'
      ? new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 })
      : new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.32, side: THREE.DoubleSide })
  );
  topDisc.rotation.x = -Math.PI / 2;
  topDisc.position.y = fillH / 2 + 0.0005;
  substance.add(topDisc);

  // Printed laboratory graduation marks + chemical formula & molarity decal on glass
  const decal = wrapLabel(rTop + 0.001, h * 0.88, 2.35, printed(420, 320, (c, w, h2) => {
    // White ceramic lab markings
    c.strokeStyle = 'rgba(255,255,255,0.9)';
    c.lineWidth = 4;
    for (const frac of [0.25, 0.5, 0.75]) {
      const y = h2 * frac;
      c.beginPath(); c.moveTo(22, y); c.lineTo(54, y); c.stroke();
    }
    // Frosted white ID patch with chemical formula & molarity
    c.fillStyle = 'rgba(255,255,255,0.92)';
    c.beginPath(); c.roundRect(72, 54, w - 104, h2 - 108, 16); c.fill();
    c.strokeStyle = cfg.badgeColor; c.lineWidth = 8; c.stroke();

    c.fillStyle = cfg.badgeColor;
    c.fillRect(76, 58, w - 112, 24);

    c.fillStyle = '#0f172a';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '900 72px system-ui,sans-serif';
    c.fillText(cfg.formula, 72 + (w - 104) / 2, 148);

    c.font = '800 32px system-ui,sans-serif';
    c.fillStyle = '#334155';
    c.fillText(cfg.word, 72 + (w - 104) / 2, 212);
  }), { transparent: true, depthWrite: false });
  decal.position.y = -0.09 + h * 0.5;
  decal.renderOrder = 4;

  g.add(substance, glassBody, decal);
  return g;
}

/**
 * Central 250 mL Borosilicate Reaction Beaker with double-walled glass, pouring lip,
 * volumetric graduations, and a pivotable liquid assembly for realistic slosh & tilt.
 */
export function beakerModel(height, radius, capacity) {
  const g = new THREE.Group();
  const wallThick = 0.005;

  const profile = [
    [0, 0],
    [radius, 0],
    [radius * 1.03, height],
    [radius * 1.08, height + 0.008],
    [radius * 1.03 - wallThick, height + 0.006],
    [radius - wallThick, 0.012],
    [0, 0.012]
  ].map(([r, y]) => new THREE.Vector2(r, y));

  const wall = new THREE.Mesh(new THREE.LatheGeometry(profile, SEG), boroGlassMat(0.25));
  wall.renderOrder = 3;

  const marks = wrapLabel(radius * 1.032, height * 0.90, 1.75, printed(320, 440, (c, w, h) => {
    c.strokeStyle = 'rgba(255,255,255,0.95)';
    c.fillStyle = 'rgba(255,255,255,0.95)';
    c.lineWidth = 5;
    c.font = '800 30px system-ui,sans-serif';
    for (let ml = 50; ml <= capacity; ml += 50) {
      const y = h * (1 - ml / capacity);
      c.beginPath(); c.moveTo(40, y); c.lineTo(112, y); c.stroke();
      c.fillText(`${ml}`, 124, y + 10);
    }
    c.font = '700 24px system-ui,sans-serif';
    c.fillText(`${capacity} mL`, 124, 34);
    c.fillText('BORO 3.3', 124, 64);
  }), { transparent: true, depthWrite: false });
  marks.position.y = height * 0.48;
  marks.renderOrder = 4;

  const liquid = new THREE.Mesh(
    new THREE.CylinderGeometry(radius - wallThick - 0.002, radius - wallThick - 0.002, 1, SEG),
    new THREE.MeshPhysicalMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.78,
      roughness: 0.08,
      ior: 1.34,
      clearcoat: 0.9
    })
  );

  const meniscus = new THREE.Mesh(
    new THREE.CircleGeometry(radius - wallThick - 0.002, SEG),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.30, side: THREE.DoubleSide })
  );
  meniscus.rotation.x = -Math.PI / 2;
  meniscus.position.y = 0.5;
  liquid.add(meniscus);

  g.add(liquid, wall, marks);
  return { group: g, liquid, meniscus };
}

export function graduatedCylinderModel() {
  const g = new THREE.Group();
  const h = 0.42, r = 0.036;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.074, 0.016, 6), boroGlassMat(0.45));
  base.position.y = 0.008;
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, SEG, 1, true), boroGlassMat(0.28));
  tube.position.y = h / 2 + 0.012;
  const marks = wrapLabel(r + 0.001, h * 0.9, 1.8, printed(220, 420, (c, w, h2) => {
    c.strokeStyle = '#ffffff'; c.fillStyle = '#ffffff'; c.lineWidth = 4;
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
  const flask = new THREE.Mesh(new THREE.LatheGeometry(pts, SEG), boroGlassMat(0.28));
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

export function phMonitorModel() {
  const g = new THREE.Group();
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.22), new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.2 }));
  chassis.position.y = 0.07;

  const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.115, 0.02), new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.25 }));
  bezel.position.set(0, 0.075, 0.108);
  bezel.rotation.x = -0.22;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 220;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.095), new THREE.MeshBasicMaterial({ map: tex }));
  screen.position.set(0, 0.076, 0.12);
  screen.rotation.x = -0.22;

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.46, 12), new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.85, roughness: 0.2 }));
  mast.position.set(-0.13, 0.23, -0.05);

  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.24, 12), new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.85, roughness: 0.2 }));
  arm.rotation.z = Math.PI / 2;
  arm.position.set(-0.23, 0.43, -0.05);

  const probe = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.009, 0.24, 14), new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.2, metalness: 0.4 }));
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

export function simpleHandRig(handColor = '#38bdf8') {
  const g = new THREE.Group();

  const jointMat = new THREE.MeshBasicMaterial({ color: handColor, depthTest: false, transparent: true, opacity: 0.95 });
  const boneMat = new THREE.LineBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: 0.92 });
  const pinchRing = new THREE.Mesh(
    new THREE.RingGeometry(0.014, 0.022, 24),
    new THREE.MeshBasicMaterial({ color: '#fbbf24', side: THREE.DoubleSide, depthTest: false, transparent: true })
  );
  pinchRing.renderOrder = 952;
  g.add(pinchRing);

  const joints = Array.from({ length: 21 }, (_, idx) => {
    const r = (idx === 4 || idx === 8) ? 0.013 : (idx === 0 ? 0.016 : 0.0085);
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 10), jointMat);
    m.renderOrder = 951;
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
  const lineGeo = new THREE.BufferGeometry();
  const positions = new Float32Array(BONE_PAIRS.length * 2 * 3);
  lineGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const lines = new THREE.LineSegments(lineGeo, boneMat);
  lines.renderOrder = 950;
  lines.frustumCulled = false;
  g.add(lines);

  function updateFromPoints(worldPts, pinchActive, cameraPos) {
    jointMat.color.set(pinchActive ? '#22c55e' : handColor);
    pinchRing.material.color.set(pinchActive ? '#22c55e' : '#fbbf24');
    pinchRing.scale.setScalar(pinchActive ? 0.8 : 1.15);

    for (let i = 0; i < 21; i++) {
      joints[i].position.copy(worldPts[i]);
    }
    BONE_PAIRS.forEach(([a, b], idx) => {
      const pa = worldPts[a], pb = worldPts[b];
      const base = idx * 6;
      positions[base] = pa.x; positions[base + 1] = pa.y; positions[base + 2] = pa.z;
      positions[base + 3] = pb.x; positions[base + 4] = pb.y; positions[base + 5] = pb.z;
    });
    lineGeo.attributes.position.needsUpdate = true;

    pinchRing.position.lerpVectors(worldPts[4], worldPts[8], 0.5);
    if (cameraPos) pinchRing.lookAt(cameraPos);
  }

  return { group: g, updateFromPoints };
}