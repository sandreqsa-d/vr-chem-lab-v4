// js/experiment.js — Chest-Calibrated Depth, Non-Inverting Wrist Orientation, Fixed-Station Fist Cycling & C#-Styled Experiments 1-3 + Tesla Coil #4
import * as THREE from '../vendor/three.module.min.js';
import { hands } from './hands.js';
import { ChemicalMix, Reaction } from './chemicalMix.js';
import { ContainerSpec, LabContainer, FoamSystem } from './containers.js';
import { labAudio } from './labAudio.js';

const TABLE_Y = 0.80;
const GAZE_DWELL_SECONDS = 1.25;

const FINGER_CHAINS = [
  [0, 1, 2, 3, 4],
  [0, 5, 6, 7, 8],
  [0, 9, 10, 11, 12],
  [0, 13, 14, 15, 16],
  [0, 17, 18, 19, 20],
];

function makeSoftDotTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.65)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const SOFT_DOT = makeSoftDotTexture();

function createCelDarkHandMaterial() {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x334155),
    roughness: 0.45,
    metalness: 0.1,
    transparent: true,
    opacity: 0.85,
  });

  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      float rim = 1.0 - max(dot(normalize(vNormal), vec3(0.0, 0.0, 1.0)), 0.0);
      if (rim > 0.62) {
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.02, 0.03, 0.05), smoothstep(0.62, 0.82, rim));
        gl_FragColor.a = mix(gl_FragColor.a, 0.96, smoothstep(0.62, 0.82, rim));
      }
      #include <dithering_fragment>
      `
    );
  };
  return mat;
}

class SculptedDarkHand3D {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.visible = false;
    parent.add(this.group);

    this.skinMat = createCelDarkHandMaterial();
    this.cuffMat = new THREE.MeshLambertMaterial({
      color: 0x1e293b,
      transparent: true,
      opacity: 0.35,
    });

    this.segments = [];
    this.jointCaps = [];

    for (let f = 0; f < FINGER_CHAINS.length; f++) {
      const chain = FINGER_CHAINS[f];
      const baseR = f === 0 ? 0.011 : f === 4 ? 0.008 : 0.0092;
      for (let s = 0; s < chain.length - 1; s++) {
        const t0 = s / (chain.length - 1);
        const t1 = (s + 1) / (chain.length - 1);
        const rBot = THREE.MathUtils.lerp(baseR, baseR * 0.68, t0);
        const rTop = THREE.MathUtils.lerp(baseR, baseR * 0.68, t1);
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, 1, 10), this.skinMat);
        this.group.add(mesh);
        this.segments.push({ a: chain[s], b: chain[s + 1], mesh });
      }
      for (let s = 1; s < chain.length; s++) {
        const t = s / (chain.length - 1);
        const r = THREE.MathUtils.lerp(baseR, baseR * 0.66, t);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 10), this.skinMat);
        this.group.add(cap);
        this.jointCaps.push({ idx: chain[s], mesh: cap });
      }
    }

    const palmGeo = new THREE.SphereGeometry(0.044, 14, 12);
    palmGeo.scale(0.95, 1.05, 0.34);
    this.palmMesh = new THREE.Mesh(palmGeo, this.skinMat);
    this.group.add(this.palmMesh);

    this.wristCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 1, 12), this.cuffMat);
    this.group.add(this.wristCuff);

    const rayGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -0.75),
    ]);
    this.pointerLine = new THREE.Line(
      rayGeo,
      new THREE.LineBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.55 })
    );
    this.group.add(this.pointerLine);

    this.pointerDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.0085, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0x0284c7 })
    );
    this.pointerDot.visible = false;
    parent.add(this.pointerDot);

    this._pts = Array.from({ length: 21 }, () => new THREE.Vector3());
    this._up = new THREE.Vector3(0, 1, 0);
    this._dir = new THREE.Vector3();
    this._mid = new THREE.Vector3();
    this._smoothAnchor = new THREE.Vector3();
    this._hasAnchor = false;
  }

  update(slot, cam) {
    if (!slot.present || !slot.points || slot.points.length < 21) {
      this.group.visible = false;
      this.pointerDot.visible = false;
      this._hasAnchor = false;
      return null;
    }
    this.group.visible = true;
    cam.updateMatrixWorld();

    if (slot.fistPalmUp) {
      this.skinMat.color.setHex(0xf59e0b);
      this.pointerDot.material.color.setHex(0xf59e0b);
    } else if (slot.pinch) {
      this.skinMat.color.setHex(0x10b981);
      this.pointerDot.material.color.setHex(0x10b981);
    } else {
      this.skinMat.color.setHex(0x334155);
      this.pointerDot.material.color.setHex(0x0284c7);
    }

    // Hand held at chest (depth=1) -> ~0.34m in front of camera; extended reach (depth=0) -> ~0.86m
    const lm0 = slot.points[0];
    const reach = THREE.MathUtils.lerp(0.86, 0.34, THREE.MathUtils.clamp(slot.depth, 0, 1));
    const vx = (lm0.x - 0.5) * 2.65 * hands.tanX() * reach;
    const vy = (0.5 - lm0.y) * 2.35 * hands.tanY() * reach;
    const targetWrist = new THREE.Vector3(vx, vy, -reach).applyMatrix4(cam.matrixWorld);
    targetWrist.y = Math.max(TABLE_Y + 0.025, targetWrist.y);

    if (!this._hasAnchor) {
      this._smoothAnchor.copy(targetWrist);
      this._hasAnchor = true;
    } else {
      this._smoothAnchor.lerp(targetWrist, 0.44);
    }

    const camQuat = cam.getWorldQuaternion(new THREE.Quaternion());
    const handScale = 0.42;
    const offset = new THREE.Vector3();

    for (let i = 0; i < 21; i++) {
      const p = slot.points[i];
      offset.set(
        (p.x - lm0.x) * hands.aspect * handScale,
        -(p.y - lm0.y) * handScale,
        ((p.z || 0) - (lm0.z || 0)) * handScale * 0.85
      );
      offset.applyQuaternion(camQuat);
      this._pts[i].copy(this._smoothAnchor).add(offset);
      this._pts[i].y = Math.max(TABLE_Y + 0.012, this._pts[i].y);
    }

    for (const seg of this.segments) {
      const pa = this._pts[seg.a];
      const pb = this._pts[seg.b];
      this._dir.subVectors(pb, pa);
      const len = this._dir.length();
      if (len < 1e-5) {
        seg.mesh.visible = false;
        continue;
      }
      seg.mesh.visible = true;
      this._mid.addVectors(pa, pb).multiplyScalar(0.5);
      seg.mesh.position.copy(this._mid);
      seg.mesh.scale.set(1, len, 1);
      seg.mesh.quaternion.setFromUnitVectors(this._up, this._dir.normalize());
    }

    for (const cap of this.jointCaps) {
      cap.mesh.position.copy(this._pts[cap.idx]);
    }

    const p0 = this._pts[0];
    const p5 = this._pts[5];
    const p9 = this._pts[9];
    const p17 = this._pts[17];

    const palmCenter = new THREE.Vector3().addVectors(p0, p9).multiplyScalar(0.5);
    const palmUp = new THREE.Vector3().subVectors(p9, p0).normalize();
    const palmAcross = new THREE.Vector3().subVectors(p17, p5).normalize();
    const palmNormal = new THREE.Vector3().crossVectors(palmAcross, palmUp).normalize();
    const orthoAcross = new THREE.Vector3().crossVectors(palmUp, palmNormal).normalize();
    const palmMat = new THREE.Matrix4().makeBasis(orthoAcross, palmUp, palmNormal);

    this.palmMesh.position.copy(palmCenter);
    this.palmMesh.quaternion.setFromRotationMatrix(palmMat);

    const cuffEnd = p0.clone().addScaledVector(palmUp, -0.08);
    this._mid.addVectors(p0, cuffEnd).multiplyScalar(0.5);
    this.wristCuff.position.copy(this._mid);
    this.wristCuff.scale.set(1, 0.08, 1);
    this.wristCuff.quaternion.setFromUnitVectors(this._up, palmUp);

    const p6 = this._pts[6];
    const p8 = this._pts[8];
    const rayDir = new THREE.Vector3().subVectors(p8, p6).normalize();
    this.pointerLine.position.copy(p8);
    this.pointerLine.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), rayDir);

    const pinchWorld = new THREE.Vector3().addVectors(this._pts[4], p8).multiplyScalar(0.5);
    return {
      pinchWorld,
      indexTip: p8.clone(),
      rayOrigin: p8.clone(),
      rayDir,
    };
  }
}

class ParticleEmitter3D {
  constructor(parent, {
    max = 80,
    additive = true,
    size = 0.04,
    life = 0.35,
    speed = 0.5,
    spread = 0.15,
    gravity = 0,
    color = new THREE.Color(1, 1, 1),
    opacity = 0.85,
  } = {}) {
    this.max = max;
    this.life = life;
    this.speed = speed;
    this.spread = spread;
    this.gravity = gravity;
    this.color = color.clone();
    this.rate = 0;
    this._acc = 0;
    this.origin = new THREE.Vector3();

    const geo = new THREE.BufferGeometry();
    this.positions = new Float32Array(max * 3);
    this.colors = new Float32Array(max * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    this.mat = new THREE.PointsMaterial({
      size,
      map: SOFT_DOT,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexColors: true,
      sizeAttenuation: true,
    });

    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    parent.add(this.points);

    this.pool = Array.from({ length: max }, () => ({
      alive: false,
      age: 0,
      maxAge: life,
      pos: new THREE.Vector3(0, -99, 0),
      vel: new THREE.Vector3(),
    }));
  }

  emit(count = 1, customPos = null) {
    for (let n = 0; n < count; n++) {
      const p = this.pool.find((x) => !x.alive) || this.pool[Math.floor(Math.random() * this.max)];
      p.alive = true;
      p.age = 0;
      p.maxAge = this.life * (0.75 + 0.5 * Math.random());
      p.pos.copy(customPos || this.origin);
      p.pos.x += (Math.random() - 0.5) * 0.012;
      p.pos.z += (Math.random() - 0.5) * 0.012;
      p.vel.set(
        (Math.random() - 0.5) * this.spread,
        this.speed * (0.8 + 0.4 * Math.random()),
        (Math.random() - 0.5) * this.spread
      );
    }
  }

  update(dt) {
    if (this.rate > 0) {
      this._acc += this.rate * dt;
      const n = Math.floor(this._acc);
      if (n > 0) {
        this._acc -= n;
        this.emit(Math.min(n, 12));
      }
    }

    for (let i = 0; i < this.max; i++) {
      const p = this.pool[i];
      if (!p.alive) {
        this.positions[i * 3 + 1] = -99;
        continue;
      }
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.alive = false;
        this.positions[i * 3 + 1] = -99;
        continue;
      }
      p.vel.y -= this.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);

      const t = p.age / p.maxAge;
      const fade = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
      this.positions[i * 3] = p.pos.x;
      this.positions[i * 3 + 1] = p.pos.y;
      this.positions[i * 3 + 2] = p.pos.z;

      this.colors[i * 3] = this.color.r * fade;
      this.colors[i * 3 + 1] = this.color.g * fade;
      this.colors[i * 3 + 2] = this.color.b * fade;
    }

    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  dispose() {
    this.points.parent?.remove(this.points);
    this.points.geometry.dispose();
    this.mat.dispose();
  }
}

function createTextSprite(text, { color = '#f8fafc', fontSize = 28, width = 512, height = 96 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.font = `800 ${fontSize}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, width / 2, height / 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  return new THREE.Mesh(new THREE.PlaneGeometry(width / 1500, height / 1500), mat);
}

class InfoBoard3D {
  constructor(parent, localPos) {
    this.root = new THREE.Group();
    this.root.position.copy(localPos);
    parent.add(this.root);

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(1.44, 0.74, 0.022),
      new THREE.MeshLambertMaterial({ color: 0x0f172a })
    );
    this.root.add(frame);

    this.canvas = document.createElement('canvas');
    this.canvas.width = 1280;
    this.canvas.height = 660;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.40, 0.70),
      new THREE.MeshBasicMaterial({ map: this.tex })
    );
    screen.position.z = 0.013;
    this.root.add(screen);

    const legMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    for (const x of [-0.58, 0.58]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.25, 0.025), legMat);
      leg.position.set(x, -0.46, -0.01);
      this.root.add(leg);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.014, 0.16), legMat);
      foot.position.set(x, -0.58, 0);
      this.root.add(foot);
    }

    this._introTitle = '';
    this._introBody = '';
    this._title = '';
    this._highlight = '';
    this._body = '';
    this._footer = '';
  }

  setIntro(title, body) {
    this._introTitle = title;
    this._introBody = body;
    this.showIntro();
  }

  showIntro() {
    this.show(this._introTitle, '', this._introBody);
  }

  show(title, highlight, body) {
    if (this._title === title && this._highlight === highlight && this._body === body) return;
    this._title = title;
    this._highlight = highlight;
    this._body = body;
    this._render();
  }

  showFooter(text) {
    if (this._footer === text) return;
    this._footer = text;
    this._render();
  }

  _wrapLines(ctx, text, maxWidth) {
    const out = [];
    for (const para of text.split('\n')) {
      if (!para.trim()) {
        out.push('');
        continue;
      }
      let line = '';
      for (const word of para.split(' ')) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > maxWidth && line) {
          out.push(line);
          line = word;
        } else {
          line = test;
        }
      }
      if (line) out.push(line);
    }
    return out;
  }

  _render() {
    const ctx = this.canvas.getContext('2d');
    const W = this.canvas.width;
    const H = this.canvas.height;

    ctx.fillStyle = '#060c18';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, W - 24, H - 24);

    let y = 74;
    ctx.fillStyle = '#38bdf8';
    ctx.font = '900 50px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(this._title, 40, y);
    y += 58;

    if (this._highlight) {
      ctx.fillStyle = '#fde047';
      ctx.font = '800 36px system-ui, sans-serif';
      ctx.fillText(this._highlight, 40, y);
      y += 54;
    } else {
      y += 10;
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = '600 33px system-ui, sans-serif';
    const lines = this._wrapLines(ctx, this._body, W - 80);
    for (const line of lines) {
      if (y > H - 98) break;
      ctx.fillText(line, 40, y);
      y += 43;
    }

    if (this._footer) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.98)';
      ctx.fillRect(18, H - 84, W - 36, 64);
      ctx.fillStyle = '#34d399';
      ctx.font = '800 29px system-ui, sans-serif';
      ctx.fillText(this._footer, 36, H - 43);
    }

    this.tex.needsUpdate = true;
  }
}

export function createExperiment(vr) {
  vr.renderer.localClippingEnabled = true;

  const group = new THREE.Group();
  const desk = new THREE.Group();
  desk.position.set(0, TABLE_Y, -0.46);
  group.add(desk);

  function buildLabBenchAndProps() {
    const benchW = 2.08;
    const benchD = 0.96;
    const topThick = 0.044;

    const topMesh = new THREE.Mesh(
      new THREE.BoxGeometry(benchW, topThick, benchD),
      new THREE.MeshLambertMaterial({ color: 0xf8fafc })
    );
    topMesh.position.set(0, -topThick * 0.5, 0);
    desk.add(topMesh);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(benchW + 0.012, 0.016, benchD + 0.012),
      new THREE.MeshLambertMaterial({ color: 0x334155 })
    );
    trim.position.set(0, -topThick + 0.008, 0);
    desk.add(trim);

    const legMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
    for (const lx of [-0.90, 0.90]) {
      for (const lz of [-0.38, 0.38]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.055, TABLE_Y - topThick, 0.055), legMat);
        leg.position.set(lx, -(TABLE_Y + topThick) * 0.5, lz);
        desk.add(leg);
      }
    }

    const scope = new THREE.Group();
    scope.position.set(-0.84, 0, -0.08);
    scope.rotation.y = 0.35;
    desk.add(scope);

    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const sBase = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.022, 0.18), whiteMat);
    sBase.position.y = 0.011;
    scope.add(sBase);

    const sArm = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.22, 0.045), whiteMat);
    sArm.position.set(0, 0.12, -0.055);
    sArm.rotation.x = 0.18;
    scope.add(sArm);

    const sStage = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.11), darkMat);
    sStage.position.set(0, 0.11, 0.01);
    scope.add(sStage);

    const sTube = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.12, 14), whiteMat);
    sTube.position.set(0, 0.23, -0.01);
    sTube.rotation.x = -0.35;
    scope.add(sTube);

    const sEye = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.05, 12), darkMat);
    sEye.position.set(0, 0.29, -0.032);
    sEye.rotation.x = -0.35;
    scope.add(sEye);

    const stand = new THREE.Group();
    stand.position.set(0.84, 0, -0.10);
    desk.add(stand);

    const stBase = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.016, 0.22), darkMat);
    stBase.position.y = 0.008;
    stand.add(stBase);

    const stRod = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.48, 10), new THREE.MeshPhongMaterial({ color: 0x64748b, shininess: 80 }));
    stRod.position.set(0, 0.24, -0.06);
    stand.add(stRod);

    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.014, 0.018), darkMat);
    clamp.position.set(0, 0.32, -0.02);
    stand.add(clamp);

    const burette = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.011, 0.36, 14),
      new THREE.MeshPhongMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.48, shininess: 95 })
    );
    burette.position.set(0, 0.26, 0.025);
    stand.add(burette);
  }

  buildLabBenchAndProps();

  const board = new InfoBoard3D(desk, new THREE.Vector3(0, 0.56, -0.36));
  const foamPool = new FoamSystem(group);

  const CATALOG = [
    { id: 'toothpaste', label: '1. კბილის პასტა' },
    { id: 'flame', label: '2. ალის ტესტი' },
    { id: 'alkali', label: '3. ტუტე მეტალები' },
    { id: 'tesla', label: '4. ტესლას კოჭა' },
  ];

  let currentIndex = 0;
  let activeExp = null;
  let dimmed = false;
  let dimSphere = null;

  const handMeshL = new SculptedDarkHand3D(group);
  const handMeshR = new SculptedDarkHand3D(group);

  const heldByHand = { Left: null, Right: null };
  const prevPinch = { Left: false, Right: false };
  const fistHoldTime = { Left: 0, Right: 0 };
  const fistTriggered = { Left: false, Right: false };

  const navBar = new THREE.Group();
  navBar.position.set(0, 0.14, -0.33);
  navBar.rotation.x = -0.22;
  desk.add(navBar);

  const navBacking = new THREE.Mesh(
    new THREE.BoxGeometry(1.42, 0.19, 0.02),
    new THREE.MeshLambertMaterial({ color: 0x060c18 })
  );
  navBar.add(navBacking);

  const navButtons = [];
  let navLightsBtn = null;

  function addNavButton(label, xPos, yPos, width, baseHex, onTrigger) {
    const mat = new THREE.MeshBasicMaterial({ color: baseHex });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, 0.072, 0.016), mat);
    mesh.position.set(xPos, yPos, 0.013);
    mesh.userData.baseColor = baseHex;
    mesh.userData.onSelect = onTrigger;
    navBar.add(mesh);

    const lbl = createTextSprite(label, { color: '#060c18', fontSize: 31, width: 480, height: 80 });
    lbl.position.set(xPos, yPos, 0.023);
    navBar.add(lbl);

    mesh.userData.updateLabel = (newText) => {
      const c = lbl.material.map.image;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.fillStyle = '#060c18';
      ctx.font = '900 31px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(newText, c.width / 2, c.height / 2);
      lbl.material.map.needsUpdate = true;
    };

    navButtons.push(mesh);
    return mesh;
  }

  CATALOG.forEach((item, idx) => {
    const x = -0.51 + idx * 0.34;
    addNavButton(item.label, x, 0.044, 0.325, 0xe2e8f0, () => selectExperiment(idx));
  });

  addNavButton('განახლება (RESET)', -0.34, -0.044, 0.66, 0xf87171, () => selectExperiment(currentIndex));
  navLightsBtn = addNavButton('განათება: დღის', 0.34, -0.044, 0.66, 0xfbbf24, () => setDimmed(!dimmed));

  const gazeRaycaster = new THREE.Raycaster();
  const fingerRaycaster = new THREE.Raycaster();
  let gazeTarget = null;
  let gazeTimer = 0;
  let gazeLocked = false;

  const raycaster = new THREE.Raycaster();
  let mouseHeld = null;
  let mouseTiltAngle = 0;
  const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(TABLE_Y + 0.14));

  vr.renderer.domElement.addEventListener('pointerdown', (e) => {
    if (vr.state.stereo) return;
    const ndc = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    vr.head.updateMatrixWorld();
    raycaster.setFromCamera(ndc, vr.head);

    const btnHits = raycaster.intersectObjects(navButtons, false);
    if (btnHits.length > 0) {
      btnHits[0].object.userData.onSelect?.();
      return;
    }

    if (activeExp) {
      if (activeExp.clickables) {
        const swHits = raycaster.intersectObjects(activeExp.clickables, true);
        if (swHits.length > 0) {
          let obj = swHits[0].object;
          while (obj && !obj.userData?.onPress) obj = obj.parent;
          obj?.userData?.onPress?.();
          return;
        }
      }

      for (const it of activeExp.grabbables) {
        const hits = raycaster.intersectObjects(it.root.children, true);
        if (hits.length > 0) {
          mouseHeld = it;
          mouseTiltAngle = 0;
          it.beginHold();
          dragPlane.constant = -(it.root.getWorldPosition(new THREE.Vector3()).y + 0.05);
          break;
        }
      }
    }
  });

  window.addEventListener('wheel', (e) => {
    if (!mouseHeld) return;
    mouseTiltAngle = THREE.MathUtils.clamp(mouseTiltAngle + Math.sign(e.deltaY) * 0.25, -0.3, 2.2);
  }, { passive: true });

  window.addEventListener('keydown', (e) => {
    if (!mouseHeld) return;
    if (e.code === 'KeyE') mouseTiltAngle = THREE.MathUtils.clamp(mouseTiltAngle + 0.22, -0.3, 2.2);
    if (e.code === 'KeyQ') mouseTiltAngle = THREE.MathUtils.clamp(mouseTiltAngle - 0.22, -0.3, 2.2);
  });

  window.addEventListener('pointermove', (e) => {
    if (!mouseHeld) return;
    const ndc = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    vr.head.updateMatrixWorld();
    raycaster.setFromCamera(ndc, vr.head);
    const hitPt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(dragPlane, hitPt)) {
      const localPt = desk.worldToLocal(hitPt);
      localPt.x = THREE.MathUtils.clamp(localPt.x, -0.75, 0.75);
      localPt.z = THREE.MathUtils.clamp(localPt.z, -0.35, 0.35);
      mouseHeld.root.position.lerp(localPt, 0.65);

      let autoTilt = 0;
      if (activeExp?.containers) {
        for (const c of activeExp.containers) {
          if (c !== mouseHeld && mouseHeld.isOver?.(c)) {
            autoTilt = 1.42;
            break;
          }
        }
      }
      const finalTilt = mouseTiltAngle !== 0 ? mouseTiltAngle : autoTilt;
      const basePitch = mouseHeld.holdStyle === 'wand' ? -0.45 : 0;
      mouseHeld.root.rotation.set(basePitch, 0, finalTilt, 'YXZ');
    }
  });

  window.addEventListener('pointerup', () => {
    if (mouseHeld) {
      mouseHeld.endHold();
      mouseHeld = null;
      mouseTiltAngle = 0;
    }
  });

  function setDimmed(state) {
    dimmed = state;
    if (!dimSphere) {
      dimSphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 18, 18),
        new THREE.MeshBasicMaterial({
          color: 0x000000,
          transparent: true,
          opacity: 0,
          side: THREE.BackSide,
          depthWrite: false,
        })
      );
      dimSphere.renderOrder = 1;
      vr.head.add(dimSphere);
    }
    dimSphere.material.opacity = dimmed ? 0.68 : 0;
    dimSphere.visible = dimmed;
    vr.scene.background = new THREE.Color(dimmed ? '#060a14' : '#e2ecf5');
    if (navLightsBtn) {
      navLightsBtn.userData.baseColor = dimmed ? 0x38bdf8 : 0xfbbf24;
      navLightsBtn.material.color.setHex(navLightsBtn.userData.baseColor);
      navLightsBtn.userData.updateLabel?.(dimmed ? 'განათება: ბნელი' : 'განათება: დღის');
    }
  }

  // ---- 1. სპილოს კბილის პასტა (Reference-Matched Tray, Glass Foot, Nameplates & Hints) ----
  function buildToothpaste(expRoot) {
    board.setIntro(
      'სპილოს კბილის პასტა (Elephant Toothpaste)',
      '1. აიღეთ კალიუმის იოდიდის (KI კატალიზატორი) ჭიქა.\n' +
      '2. მიიტანეთ მაღალი ცილინდრის მწვანე რგოლთან და დახარეთ ჩასასხმელად.\n\n' +
      'ცილინდრში ასხია 30% H2O2, საპონი და ფერადი ზოლები. დააკვირდით ეგზოთერმულ ამოფრქვევას!'
    );

    const containers = [];
    const trayMat = new THREE.MeshPhongMaterial({ color: 0xd1d5db, shininess: 65 });
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.008, 0.40), trayMat);
    tray.position.set(0, 0.004, -0.03);
    expRoot.add(tray);

    for (const [rx, rz, sx, sz] of [
      [0, -0.23, 0.62, 0.008],
      [0, 0.17, 0.62, 0.008],
      [-0.31, -0.03, 0.008, 0.40],
      [0.31, -0.03, 0.008, 0.40],
    ]) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.028, sz), trayMat);
      rim.position.set(rx, 0.014, rz);
      expRoot.add(rim);
    }

    const cylFoot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.052, 0.006, 20),
      new THREE.MeshPhongMaterial({ color: 0xdbeafe, shininess: 90 })
    );
    cylFoot.position.set(0, 0.011, -0.03);
    expRoot.add(cylFoot);

    let started = false;
    const cylSpec = ContainerSpec.Cylinder;
    const cylY = 0.014 + cylSpec.wall + cylSpec.length * 0.5;
    const cylinder = new LabContainer({
      spec: cylSpec,
      label: '30% H2O2 + საპონი',
      mix: ChemicalMix.peroxideWithSoap(140),
      parent: expRoot,
      localPos: new THREE.Vector3(0, cylY, -0.03),
      grabbable: false,
      onReaction: (r) => {
        if (r === Reaction.Decomposition && !started) {
          started = true;
          board.show(
            'კატალიზური დაშლა — სპილოს კბილის პასტა!',
            '2 H2O2(aq) → 2 H2O(l) + O2(g)   [კატალიზატორი: I-]',
            'იოდიდის იონები აჩქარებენ წყალბადის ზეჟანგის დაშლას წყლად და ჟანგბადად. საპონი იჭერს ჟანგბადს მილიარდობით ბუშტუკში და წარმოქმნის ცხელ, ორთქლიან ქაფს.'
          );
        }
      },
    });
    cylinder.catchRadius = 0.16;
    cylinder.foamPalette = [
      new THREE.Color(0.96, 0.26, 0.45),
      new THREE.Color(1.0, 0.83, 0.22),
      new THREE.Color(0.26, 0.56, 1.0),
      new THREE.Color(0.36, 0.86, 0.42),
      new THREE.Color(0.98, 0.97, 0.94),
      new THREE.Color(0.68, 0.38, 0.95),
    ];
    containers.push(cylinder);

    const bSpec = ContainerSpec.Beaker;
    const beakerPos = new THREE.Vector3(0.32, bSpec.wall + bSpec.length * 0.5, 0.16);
    const beaker = new LabContainer({
      spec: bSpec,
      label: 'KI კატალიზატორი',
      mix: ChemicalMix.potassiumIodide(55),
      parent: expRoot,
      localPos: beakerPos,
      grabbable: true,
    });
    beaker.returnHomeOnRelease = true;
    containers.push(beaker);

    const cylCard = createTextSprite('30% H2O2 + საპონი + საღებავი', { color: '#0f172a', fontSize: 22, width: 420, height: 52 });
    cylCard.rotation.x = -Math.PI / 4;
    cylCard.position.set(0, 0.025, 0.08);
    expRoot.add(cylCard);

    const beakerCard = createTextSprite('KI კატალიზატორი', { color: '#0f172a', fontSize: 22, width: 280, height: 52 });
    beakerCard.rotation.x = -Math.PI / 3;
    beakerCard.position.set(beakerPos.x, 0.012, beakerPos.z + 0.065);
    expRoot.add(beakerCard);

    const grabHint = createTextSprite('1. აიღეთ ჭიქა', { color: '#0284c7', fontSize: 24, width: 260, height: 52 });
    grabHint.position.set(beakerPos.x, beakerPos.y + 0.09, beakerPos.z);
    expRoot.add(grabHint);

    const pourHint = createTextSprite('2. მიიტანეთ ცილინდრთან', { color: '#059669', fontSize: 24, width: 340, height: 52 });
    pourHint.position.set(0, cylY + cylSpec.length * 0.5 + 0.08, -0.03);
    pourHint.visible = false;
    expRoot.add(pourHint);

    const zoneMat = new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
    const zone = new THREE.Mesh(new THREE.RingGeometry(0.04, 0.15, 28), zoneMat);
    zone.rotation.x = -Math.PI / 2;
    zone.position.set(0, cylY + cylSpec.length * 0.5 + 0.008, -0.03);
    zone.visible = false;
    expRoot.add(zone);

    const steam = new ParticleEmitter3D(expRoot, {
      max: 60,
      additive: false,
      size: 0.06,
      life: 2.0,
      speed: 0.12,
      spread: 0.18,
      color: new THREE.Color(0.95, 0.97, 1.0),
      opacity: 0.38,
    });
    steam.origin.set(0, cylY + cylSpec.length * 0.5 + 0.02, -0.03);

    const glow = new THREE.PointLight(0xff7722, 0, 0.9);
    glow.position.set(0, cylY + cylSpec.length * 0.5 + 0.04, 0.01);
    expRoot.add(glow);

    return {
      containers,
      grabbables: [beaker],
      update(dt, time) {
        for (const c of containers) c.update(dt, containers, foamPool);
        const holding = beaker.isHeld;
        const over = holding && beaker.isOver(cylinder);

        grabHint.visible = !started && !holding;
        grabHint.position.y = beakerPos.y + 0.09 + 0.007 * Math.sin(time * 3.5);

        pourHint.visible = !started && holding;
        pourHint.position.y = cylY + cylSpec.length * 0.5 + 0.08 + 0.007 * Math.sin(time * 3.5);

        zone.visible = !started && holding;
        if (zone.visible) zoneMat.opacity = over ? 0.72 : 0.35;

        steam.rate = 28 * cylinder.heat;
        steam.update(dt);
        glow.intensity = cylinder.heat * 2.4;
      },
      dispose() {
        for (const c of containers) c.dispose();
        steam.dispose();
      },
    };
  }

  // ---- 2. ალის ტესტი (Reference-Matched Burner Collar, Gas Tap, Recessed Holder & Hints) ----
  function buildFlameTest(expRoot) {
    board.setIntro(
      'ალის ტესტი (ორივე ხელით შერევა)',
      '1. აიღეთ მავთულის მარყუჟი მეტალის მარილით (Cu, Li, Na, K, Mg).\n' +
      '2. მიიტანეთ სანთურის ალთან — შეგიძლიათ ორივე ხელით ორი მეტალი ერთად შეურიოთ!'
    );

    const burnerPos = new THREE.Vector3(-0.08, 0, -0.02);
    const matDark = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const matSteel = new THREE.MeshPhongMaterial({ color: 0x94a3b8, shininess: 80 });
    const matCollar = new THREE.MeshPhongMaterial({ color: 0x64748b, shininess: 70 });

    const heatMat = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.006, 0.24), matDark);
    heatMat.position.set(burnerPos.x, 0.003, burnerPos.z);
    expRoot.add(heatMat);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.052, 0.014, 20), matDark);
    base.position.set(burnerPos.x, 0.013, burnerPos.z);
    expRoot.add(base);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.016, 18), matCollar);
    collar.position.set(burnerPos.x, 0.028, burnerPos.z);
    expRoot.add(collar);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.11, 18), matSteel);
    barrel.position.set(burnerPos.x, 0.075, burnerPos.z);
    expRoot.add(barrel);

    const gasTap = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.022), matSteel);
    gasTap.position.set(burnerPos.x, 0.024, burnerPos.z - 0.022);
    expRoot.add(gasTap);

    const gasHose = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0055, 0.0055, 0.24, 10),
      new THREE.MeshLambertMaterial({ color: 0xf97316 })
    );
    gasHose.rotation.x = Math.PI / 2;
    gasHose.position.set(burnerPos.x, 0.008, burnerPos.z - 0.14);
    expRoot.add(gasHose);

    const flameBase = new THREE.Group();
    flameBase.position.set(burnerPos.x, 0.132, burnerPos.z);
    expRoot.add(flameBase);

    const flameParticles = new ParticleEmitter3D(flameBase, {
      max: 95,
      additive: true,
      size: 0.048,
      life: 0.26,
      speed: 0.52,
      spread: 0.05,
      color: new THREE.Color(0.25, 0.55, 1.0),
      opacity: 0.9,
    });
    flameParticles.rate = 125;

    const coreParticles = new ParticleEmitter3D(flameBase, {
      max: 45,
      additive: true,
      size: 0.024,
      life: 0.14,
      speed: 0.32,
      spread: 0.025,
      color: new THREE.Color(0.45, 0.75, 1.0),
      opacity: 0.95,
    });
    coreParticles.rate = 70;

    const glowMat = new THREE.SpriteMaterial({
      map: SOFT_DOT,
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glowSprite = new THREE.Sprite(glowMat);
    glowSprite.position.y = 0.065;
    glowSprite.scale.setScalar(0.28);
    flameBase.add(glowSprite);

    const flameLight = new THREE.PointLight(0x3b82f6, 1.1, 1.8);
    flameLight.position.y = 0.07;
    flameBase.add(flameLight);

    labAudio.setRoar(0.45);

    const SAMPLES = [
      { sym: 'Cu', name: 'სპილენძი (Cu)', salt: 'CuCl2', colour: 'ზურმუხტისფერი მწვანე', hex: 0x10b981, powder: 0x14b8a6, sci: 'სპილენძის იონები ასხივებენ მწვანე სინათლეს (~510–530 ნმ).' },
      { sym: 'Li', name: 'ლითიუმი (Li)', salt: 'LiCl', colour: 'ჟოლოსფერი წითელი', hex: 0xf43f5e, powder: 0xe2e8f0, sci: 'ლითიუმი იძლევა მკვეთრ წითელ სპექტრულ ხაზს (671 ნმ).' },
      { sym: 'Na', name: 'ნატრიუმი (Na)', salt: 'NaCl', colour: 'კაშკაშა ყვითელი', hex: 0xfacc15, powder: 0xe2e8f0, sci: 'ნატრიუმი ასხივებს ინტენსიურ ყვითელ სინათლეს (589 ნმ).' },
      { sym: 'K', name: 'კალიუმი (K)', salt: 'KCl', colour: 'იასამნისფერი', hex: 0xc084fc, powder: 0xe2e8f0, sci: 'კალიუმი იძლევა ღია იასამნისფერ ალს (766 ნმ და 404 ნმ).' },
      { sym: 'Mg', name: 'მაგნიუმი (Mg)', salt: 'Mg', colour: 'კაშკაშა თეთრი ნათება', hex: 0xffffff, powder: 0x94a3b8, sci: 'მაგნიუმი იწვის თვალისმომჭრელი თეთრი ალის ნათებით.' },
    ];

    const holderPos = new THREE.Vector3(0.26, 0, 0.14);
    const holder = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.04, 0.064),
      new THREE.MeshLambertMaterial({ color: 0xf1f5f9 })
    );
    holder.position.set(holderPos.x, 0.02, holderPos.z);
    expRoot.add(holder);

    const holeMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    const loops = [];
    SAMPLES.forEach((s, i) => {
      const x = holderPos.x - 0.12 + i * 0.06;

      const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.002, 12), holeMat);
      hole.position.set(x, 0.041, holderPos.z);
      expRoot.add(hole);

      const lbl = createTextSprite(s.sym, { color: '#0f172a', fontSize: 32, width: 110, height: 70 });
      lbl.position.set(x, 0.02, holderPos.z + 0.034);
      expRoot.add(lbl);

      const root = new THREE.Group();
      const homePos = new THREE.Vector3(x, 0.075, holderPos.z);
      root.position.copy(homePos);
      expRoot.add(root);

      const handle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.008, 0.008, 0.09, 10),
        new THREE.MeshLambertMaterial({ color: 0x78350f })
      );
      root.add(handle);

      const wire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0018, 0.0018, 0.09, 6),
        matSteel
      );
      wire.position.y = 0.09;
      root.add(wire);

      const tipMat = new THREE.MeshStandardMaterial({ color: s.powder, emissive: 0x000000, roughness: 0.3 });
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 10, 10), tipMat);
      tip.position.y = 0.138;
      root.add(tip);

      loops.push({
        sample: s,
        holdStyle: 'wand',
        root,
        tip,
        tipMat,
        homeLocalPos: homePos.clone(),
        homeLocalQuat: new THREE.Quaternion(),
        isHeld: false,
        isHovered: false,
        beginHold() { this.isHeld = true; },
        endHold() {
          this.isHeld = false;
          this.root.position.copy(this.homeLocalPos);
          this.root.quaternion.copy(this.homeLocalQuat);
        },
      });
    });

    const grabHint = createTextSprite('1. აიღეთ მარყუჟი', { color: '#0284c7', fontSize: 24, width: 280, height: 52 });
    grabHint.position.set(holderPos.x, 0.25, holderPos.z);
    expRoot.add(grabHint);

    const flameHint = createTextSprite('2. წვერი ალში', { color: '#059669', fontSize: 24, width: 260, height: 52 });
    flameHint.position.set(burnerPos.x, 0.28, burnerPos.z);
    flameHint.visible = false;
    expRoot.add(flameHint);

    let currentColor = new THREE.Color(0x3b82f6);
    let shownKey = '';
    let inFlameTimer = 0;

    return {
      containers: [],
      grabbables: loops,
      update(dt, time) {
        const flameWorld = flameBase.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.06, 0));
        const activeSamples = [];
        let anyHeld = false;

        for (const lp of loops) {
          if (lp.isHeld) anyHeld = true;
          const tipWorld = lp.tip.getWorldPosition(new THREE.Vector3());
          const d = tipWorld.distanceTo(flameWorld);
          if (d < 0.13) activeSamples.push(lp.sample);
        }

        grabHint.visible = !anyHeld && shownKey === '';
        grabHint.position.y = 0.25 + 0.007 * Math.sin(time * 3.5);
        flameHint.visible = anyHeld && activeSamples.length === 0;
        flameHint.position.y = 0.28 + 0.007 * Math.sin(time * 3.5);

        const targetColor = new THREE.Color(0x3b82f6);
        if (activeSamples.length === 1) {
          targetColor.setHex(activeSamples[0].hex);
        } else if (activeSamples.length >= 2) {
          targetColor.setHex(activeSamples[0].hex).lerp(new THREE.Color(activeSamples[1].hex), 0.5);
        }

        currentColor.lerp(targetColor, 1 - Math.exp(-6 * dt));

        const flicker = 0.88 + 0.14 * Math.sin(time * 28) * Math.cos(time * 19);
        flameParticles.color.copy(currentColor);
        flameParticles.rate = activeSamples.length > 0 ? 185 : 125;
        flameParticles.update(dt);
        coreParticles.update(dt);

        glowMat.color.copy(currentColor);
        glowMat.opacity = (activeSamples.length > 0 ? 0.62 : 0.30) * flicker;
        glowSprite.scale.setScalar((activeSamples.length > 0 ? 0.42 : 0.28) * flicker);

        flameLight.color.copy(currentColor);
        flameLight.intensity = (activeSamples.length > 0 ? 2.8 : 0.9) * flicker;

        for (const lp of loops) {
          const hot = activeSamples.includes(lp.sample);
          lp.tipMat.color.lerp(new THREE.Color(hot ? lp.sample.hex : lp.sample.powder), 0.18);
          lp.tipMat.emissive.setHex(hot ? lp.sample.hex : 0x000000);
          lp.tipMat.emissiveIntensity = hot ? 1.5 : 0;
        }

        if (activeSamples.length > 0) {
          inFlameTimer += dt;
          const key = activeSamples.map((s) => s.sym).sort().join('+');
          if (inFlameTimer > 0.3 && shownKey !== key) {
            shownKey = key;
            if (activeSamples.length >= 2) {
              const s1 = activeSamples[0];
              const s2 = activeSamples[1];
              board.show(
                `კომბინირებული ალი: ${s1.sym} + ${s2.sym}`,
                `${s1.salt} + ${s2.salt}  →  შერეული სპექტრი`,
                `ორივე მეტალის იონი ერთდროულად ასხივებს სინათლეს: ${s1.name} (${s1.colour}) და ${s2.name} (${s2.colour}).`
              );
            } else {
              const s = activeSamples[0];
              board.show(
                `${s.name} — ალის ფერი: ${s.colour}`,
                `${s.salt}  →  ${s.colour} ალი`,
                `გაცხელებისას ელექტრონები გადადიან მაღალ ენერგეტიკულ დონეზე, უკან დაბრუნებისას კი ასხივებენ კონკრეტული ტალღის სიგრძის სინათლეს.\n${s.sci}`
              );
            }
          }
        } else {
          inFlameTimer = 0;
        }
      },
      dispose() {
        labAudio.setRoar(0);
        flameParticles.dispose();
        coreParticles.dispose();
      },
    };
  }

  // ---- 3. ტუტე მეტალები წყალში (Reference-Matched Framed Tank, Oil Dishes, Droplets & Hints) ----
  function buildAlkaliMetals(expRoot) {
    board.setIntro(
      'ტუტე მეტალები წყალში (Alkali Metals)',
      '1. აიღეთ ნატრიუმის (Na) ან კალიუმის (K) ნაჭერი ზეთიანი ფინჯნიდან.\n' +
      '2. მიიტანეთ წყლის ავზის თავზე და გაუშვით ხელი.\n\n' +
      'დააკვირდით რეაქციის სისწრაფესა და ფენოლფთალეინის გაწითლებას!'
    );

    const tankPos = new THREE.Vector3(-0.06, 0, -0.02);
    const halfX = 0.18;
    const halfZ = 0.11;
    const tankH = 0.16;
    const waterH = 0.11;

    const tankBase = new THREE.Mesh(
      new THREE.BoxGeometry(halfX * 2 + 0.024, 0.006, halfZ * 2 + 0.024),
      new THREE.MeshLambertMaterial({ color: 0x1e293b })
    );
    tankBase.position.set(tankPos.x, 0.003, tankPos.z);
    expRoot.add(tankBase);

    const glassMat = new THREE.MeshPhongMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.28,
      shininess: 95,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const tankWalls = new THREE.Mesh(new THREE.BoxGeometry(halfX * 2, tankH, halfZ * 2), glassMat);
    tankWalls.position.set(tankPos.x, tankH * 0.5 + 0.004, tankPos.z);
    expRoot.add(tankWalls);

    const rimMat = new THREE.MeshPhongMaterial({ color: 0xe2e8f0, shininess: 70 });
    for (const [rx, rz, sx, sz] of [
      [tankPos.x, tankPos.z - halfZ, halfX * 2 + 0.008, 0.008],
      [tankPos.x, tankPos.z + halfZ, halfX * 2 + 0.008, 0.008],
      [tankPos.x - halfX, tankPos.z, 0.008, halfZ * 2 + 0.008],
      [tankPos.x + halfX, tankPos.z, 0.008, halfZ * 2 + 0.008],
    ]) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.007, sz), rimMat);
      rim.position.set(rx, tankH + 0.005, rz);
      expRoot.add(rim);
    }

    const waterCard = createTextSprite('წყალი + ფენოლფთალეინი', { color: '#0f172a', fontSize: 22, width: 340, height: 52 });
    waterCard.rotation.x = -Math.PI / 3;
    waterCard.position.set(tankPos.x, 0.006, tankPos.z + halfZ + 0.048);
    expRoot.add(waterCard);

    const waterMat = new THREE.MeshLambertMaterial({
      color: new THREE.Color(0.38, 0.72, 0.96),
      transparent: true,
      opacity: 0.58,
    });
    const waterMesh = new THREE.Mesh(new THREE.BoxGeometry(halfX * 1.96, waterH, halfZ * 1.96), waterMat);
    waterMesh.position.set(tankPos.x, waterH * 0.5 + 0.005, tankPos.z);
    expRoot.add(waterMesh);

    const zoneMat = new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.32, side: THREE.DoubleSide });
    const dropZone = new THREE.Mesh(new THREE.PlaneGeometry((halfX + 0.1) * 2, (halfZ + 0.1) * 2), zoneMat);
    dropZone.rotation.x = -Math.PI / 2;
    dropZone.position.set(tankPos.x, tankH + 0.008, tankPos.z);
    dropZone.visible = false;
    expRoot.add(dropZone);

    const sparks = new ParticleEmitter3D(expRoot, {
      max: 85,
      additive: true,
      size: 0.016,
      life: 0.45,
      speed: 0.65,
      spread: 0.95,
      gravity: 1.8,
      color: new THREE.Color(1.0, 0.8, 0.35),
      opacity: 0.95,
    });
    const reactFlame = new ParticleEmitter3D(expRoot, {
      max: 55,
      additive: true,
      size: 0.036,
      life: 0.22,
      speed: 0.35,
      spread: 0.08,
      color: new THREE.Color(1.0, 0.62, 0.12),
      opacity: 0.9,
    });
    const smoke = new ParticleEmitter3D(expRoot, {
      max: 55,
      additive: false,
      size: 0.055,
      life: 1.6,
      speed: 0.14,
      spread: 0.14,
      color: new THREE.Color(0.92, 0.94, 0.96),
      opacity: 0.42,
    });
    const droplets = new ParticleEmitter3D(expRoot, {
      max: 45,
      additive: false,
      size: 0.012,
      life: 0.65,
      speed: 0.55,
      spread: 0.65,
      gravity: 2.2,
      color: new THREE.Color(0.85, 0.94, 1.0),
      opacity: 0.85,
    });
    const reactLight = new THREE.PointLight(0xffaa33, 0, 1.0);
    expRoot.add(reactLight);

    let pinkness = 0;
    let anyDropped = false;
    const activePieces = [];
    const grabbables = [];

    function spawnPiece(isSodium, dishPos) {
      const root = new THREE.Group();
      const homePos = new THREE.Vector3(dishPos.x, 0.016, dishPos.z);
      root.position.copy(homePos);
      expRoot.add(root);

      const lump = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.012, 0),
        new THREE.MeshPhongMaterial({ color: isSodium ? 0x64748b : 0x8b5cf6, shininess: 80 })
      );
      root.add(lump);

      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.011, 12, 12),
        new THREE.MeshPhongMaterial({ color: 0xf8fafc, shininess: 100 })
      );
      ball.visible = false;
      root.add(ball);

      const piece = {
        isSodium,
        root,
        lump,
        ball,
        dishPos,
        homeLocalPos: homePos.clone(),
        homeLocalQuat: new THREE.Quaternion(),
        state: 'ready',
        isHeld: false,
        isHovered: false,
        life: 0,
        duration: isSodium ? 5.2 : 3.6,
        vel: new THREE.Vector3(),
        beginHold() { if (this.state === 'ready') this.isHeld = true; },
        endHold() {
          this.isHeld = false;
          if (this.state !== 'ready') return;
          const p = this.root.position;
          const over = Math.abs(p.x - tankPos.x) < halfX + 0.16 && Math.abs(p.z - tankPos.z) < halfZ + 0.16 && p.y > waterH * 0.35;
          if (!over) {
            this.root.position.copy(this.homeLocalPos);
            return;
          }
          anyDropped = true;
          this.state = 'reacting';
          this.root.position.set(
            THREE.MathUtils.clamp(p.x, tankPos.x - halfX + 0.02, tankPos.x + halfX - 0.02),
            waterH + 0.008,
            THREE.MathUtils.clamp(p.z, tankPos.z - halfZ + 0.02, tankPos.z + halfZ - 0.02)
          );
          const ang = Math.random() * Math.PI * 2;
          const spd = isSodium ? 0.18 : 0.30;
          this.vel.set(Math.cos(ang) * spd, 0, Math.sin(ang) * spd);
          sparks.emit(20, this.root.position);
          droplets.emit(16, this.root.position);
          labAudio.setHiss(isSodium ? 0.35 : 0.55);

          if (isSodium) {
            board.show(
              'ნატრიუმი + წყალი',
              '2 Na(s) + 2 H2O(l) → 2 NaOH(aq) + H2(g)',
              'ნატრიუმი წყალზე მსუბუქია, დნება ბურთულად და გამოყოფილი წყალბადი ასრიალებს ზედაპირზე. წარმოქმნილი ტუტე (NaOH) ფენოლფთალეინს ჟოლოსფრად ღებავს.'
            );
          } else {
            board.show(
              'კალიუმი + წყალი',
              '2 K(s) + 2 H2O(l) → 2 KOH(aq) + H2(g)',
              'კალიუმი ბევრად უფრო აქტიურად რეაგირებს, ვიდრე ნატრიუმი — გამოყოფილი წყალბადი მყისიერად აალდება და იწვის იასამნისფერი ალით.'
            );
          }

          setTimeout(() => {
            if (expRoot.parent) spawnPiece(isSodium, dishPos);
          }, 2000);
        },
      };

      activePieces.push(piece);
      grabbables.push(piece);
    }

    const dishes = [
      { isSodium: true, pos: new THREE.Vector3(0.24, 0, 0.13), label: 'Na (ნატრიუმი)' },
      { isSodium: false, pos: new THREE.Vector3(0.39, 0, 0.13), label: 'K (კალიუმი)' },
    ];
    for (const d of dishes) {
      const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.008, 18), glassMat);
      dish.position.set(d.pos.x, 0.004, d.pos.z);
      expRoot.add(dish);

      const oil = new THREE.Mesh(
        new THREE.CylinderGeometry(0.034, 0.034, 0.004, 18),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.6 })
      );
      oil.position.set(d.pos.x, 0.005, d.pos.z);
      expRoot.add(oil);

      const lbl = createTextSprite(d.label, { color: '#0f172a', fontSize: 26, width: 280, height: 64 });
      lbl.rotation.x = -Math.PI / 2;
      lbl.position.set(d.pos.x, 0.003, d.pos.z + 0.06);
      expRoot.add(lbl);

      spawnPiece(d.isSodium, d.pos);
    }

    const grabHint = createTextSprite('1. აიღეთ მეტალი', { color: '#0284c7', fontSize: 24, width: 260, height: 52 });
    grabHint.position.set(0.315, 0.12, 0.13);
    expRoot.add(grabHint);

    const dropHint = createTextSprite('2. გაუშვით ავზის თავზე', { color: '#059669', fontSize: 24, width: 320, height: 52 });
    dropHint.position.set(tankPos.x, tankH + 0.08, tankPos.z);
    dropHint.visible = false;
    expRoot.add(dropHint);

    let flash = 0;

    return {
      containers: [],
      grabbables,
      update(dt, time) {
        let anyHeld = false;
        let anyOver = false;
        let reactingPiece = null;

        for (const pc of activePieces) {
          if (pc.isHeld) {
            anyHeld = true;
            const p = pc.root.position;
            if (Math.abs(p.x - tankPos.x) < halfX + 0.16 && Math.abs(p.z - tankPos.z) < halfZ + 0.16 && p.y > waterH * 0.35) {
              anyOver = true;
            }
          }
          if (pc.state === 'reacting') {
            reactingPiece = pc;
            pc.life += dt;
            pinkness = Math.min(1, pinkness + dt * 0.12);

            if (pc.life > 0.4 && pc.lump.visible) {
              pc.lump.visible = false;
              pc.ball.visible = true;
            }

            if (Math.random() < dt * 5) {
              const ang = Math.random() * Math.PI * 2;
              const spd = pc.isSodium ? 0.18 : 0.30;
              pc.vel.set(Math.cos(ang) * spd, 0, Math.sin(ang) * spd);
            }

            pc.root.position.addScaledVector(pc.vel, dt);
            if (pc.root.position.x > tankPos.x + halfX - 0.02) pc.vel.x = -Math.abs(pc.vel.x);
            if (pc.root.position.x < tankPos.x - halfX + 0.02) pc.vel.x = Math.abs(pc.vel.x);
            if (pc.root.position.z > tankPos.z + halfZ - 0.02) pc.vel.z = -Math.abs(pc.vel.z);
            if (pc.root.position.z < tankPos.z - halfZ + 0.02) pc.vel.z = Math.abs(pc.vel.z);

            const rem = Math.max(0.25, 1 - pc.life / pc.duration);
            pc.lump.scale.setScalar(rem);
            pc.ball.scale.setScalar(rem);

            sparks.origin.copy(pc.root.position);
            reactFlame.origin.copy(pc.root.position);
            smoke.origin.copy(pc.root.position).add(new THREE.Vector3(0, 0.015, 0));

            sparks.color.setHex(pc.isSodium ? 0xffcc44 : 0xd8b4fe);
            reactFlame.color.setHex(pc.isSodium ? 0xff9911 : 0xc084fc);
            sparks.rate = pc.isSodium ? 24 : 45;
            reactFlame.rate = pc.isSodium ? 16 : 60;
            smoke.rate = 14;

            reactLight.position.copy(pc.root.position).add(new THREE.Vector3(0, 0.04, 0));
            reactLight.color.setHex(pc.isSodium ? 0xff9911 : 0xc084fc);
            reactLight.intensity = (pc.isSodium ? 0.9 : 1.6) * (0.8 + 0.4 * Math.random());

            if (pc.life >= pc.duration) {
              pc.state = 'done';
              pc.root.visible = false;
              sparks.emit(35, pc.root.position);
              reactFlame.emit(20, pc.root.position);
              droplets.emit(24, pc.root.position);
              flash = 1.0;
              labAudio.playPop(pc.isSodium ? 0.6 : 0.9);
            }
          }
        }

        if (!reactingPiece) {
          labAudio.setHiss(0);
          sparks.rate = 0;
          reactFlame.rate = 0;
          smoke.rate = 0;
          flash = Math.max(0, flash - dt * 3);
          reactLight.intensity = flash * 3.5;
        }

        sparks.update(dt);
        reactFlame.update(dt);
        smoke.update(dt);
        droplets.update(dt);

        grabHint.visible = !anyHeld && !anyDropped;
        grabHint.position.y = 0.12 + 0.007 * Math.sin(time * 3.5);
        dropHint.visible = anyHeld;
        dropHint.position.y = tankH + 0.08 + 0.007 * Math.sin(time * 3.5);

        dropZone.visible = anyHeld;
        zoneMat.opacity = anyOver ? 0.6 : 0.32;
        waterMat.color.copy(new THREE.Color(0.38, 0.72, 0.96)).lerp(new THREE.Color(0.95, 0.22, 0.65), pinkness);
      },
      dispose() {
        labAudio.setHiss(0);
        sparks.dispose();
        reactFlame.dispose();
        smoke.dispose();
        droplets.dispose();
      },
    };
  }

  // ---- 4. ტესლას კოჭა (Tesla Coil — Untouched) ----
  function buildTeslaCoil(expRoot) {
    board.setIntro(
      'ტესლას კოჭა (მაღალი ძაბვის რეზონანსი)',
      '1. დააჭირეთ წითელ/მწვანე ჩამრთველს (ან მიიტანეთ ხელი) კოჭის ჩასართავად.\n' +
      '2. აიღეთ ნეონის ნათურა და მიუახლოვეთ ტესლას კოჭას — ის აინთება სადენების გარეშე!\n' +
      'რჩევა: დააჭირეთ „განათება: ბნელი“-ს, რომ ელვა და პლაზმა მაქსიმალურად კაშკაშა გამოჩნდეს!'
    );

    const coilPos = new THREE.Vector3(-0.08, 0, -0.02);
    const matBase = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const matCopper = new THREE.MeshPhongMaterial({ color: 0xd97706, specular: 0xfde68a, shininess: 90 });
    const matSteel = new THREE.MeshPhongMaterial({ color: 0xe2e8f0, specular: 0xffffff, shininess: 110 });
    const matBrass = new THREE.MeshPhongMaterial({ color: 0xfbbf24, specular: 0xffffff, shininess: 100 });

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.024, 0.22), matBase);
    base.position.set(coilPos.x, 0.012, coilPos.z);
    expRoot.add(base);

    const secondary = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.22, 20), matCopper);
    secondary.position.set(coilPos.x, 0.134, coilPos.z);
    expRoot.add(secondary);

    const primary = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.005, 10, 24), matCopper);
    primary.rotation.x = Math.PI / 2;
    primary.position.set(coilPos.x, 0.042, coilPos.z);
    expRoot.add(primary);

    const toroid = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.016, 14, 28), matSteel);
    toroid.rotation.x = Math.PI / 2;
    toroid.position.set(coilPos.x, 0.255, coilPos.z);
    expRoot.add(toroid);

    const terminalWorld = new THREE.Vector3(coilPos.x, 0.255, coilPos.z);

    const gndPos = new THREE.Vector3(-0.30, 0, -0.02);
    const gndBase = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.014, 16), matBase);
    gndBase.position.set(gndPos.x, 0.007, gndPos.z);
    expRoot.add(gndBase);

    const gndRod = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.22, 10), matSteel);
    gndRod.position.set(gndPos.x, 0.12, gndPos.z);
    expRoot.add(gndRod);

    const gndSphere = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 16), matBrass);
    gndSphere.position.set(gndPos.x, 0.235, gndPos.z);
    expRoot.add(gndSphere);

    let powerOn = true;
    const swBase = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.09), matBase);
    swBase.position.set(-0.28, 0.01, 0.16);
    expRoot.add(swBase);

    const swMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });
    const swBtn = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.016, 0.065), swMat);
    swBtn.position.set(-0.28, 0.025, 0.16);
    expRoot.add(swBtn);

    const swLbl = createTextSprite('ჩართულია (ON)', { color: '#0f172a', fontSize: 22, width: 220, height: 54 });
    swLbl.rotation.x = -Math.PI / 2;
    swLbl.position.set(-0.28, 0.003, 0.235);
    expRoot.add(swLbl);

    swBtn.userData.onPress = () => {
      powerOn = !powerOn;
      swMat.color.setHex(powerOn ? 0x10b981 : 0xef4444);
      const c = swLbl.material.map.image;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.fillStyle = '#0f172a';
      ctx.font = '800 22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(powerOn ? 'ჩართულია (ON)' : 'გამორთულია', c.width / 2, c.height / 2);
      swLbl.material.map.needsUpdate = true;

      if (powerOn) {
        board.show(
          'ტესლას კოჭა აქტიურია — მაღალი სიხშირის ველი',
          'V_out ≈ 150,000 V   |   f ≈ 250 kHz',
          'პირველადი და მეორადი კოჭების რეზონანსი ქმნის მაღალ ძაბვას. ელექტრული განმუხტვა იონიზებს ჰაერს და აანთებს ნეონის ნათურას უსადენოდ!'
        );
      }
    };

    const ARC_SEGMENTS = 12;
    function createLightningArc(colorHex) {
      const geo = new THREE.BufferGeometry();
      const pts = new Float32Array((ARC_SEGMENTS + 1) * 3);
      geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95 });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      expRoot.add(line);
      return { line, pts };
    }

    const arcMain = createLightningArc(0xd8b4fe);
    const arcGlow = createLightningArc(0x8b5cf6);
    const arcTube = createLightningArc(0xf0abfc);

    function updateArc(arc, start, end, jitter = 0.022) {
      for (let i = 0; i <= ARC_SEGMENTS; i++) {
        const t = i / ARC_SEGMENTS;
        const env = Math.sin(t * Math.PI);
        arc.pts[i * 3] = THREE.MathUtils.lerp(start.x, end.x, t) + (Math.random() - 0.5) * jitter * env;
        arc.pts[i * 3 + 1] = THREE.MathUtils.lerp(start.y, end.y, t) + (Math.random() - 0.5) * jitter * env;
        arc.pts[i * 3 + 2] = THREE.MathUtils.lerp(start.z, end.z, t) + (Math.random() - 0.5) * jitter * env;
      }
      arc.line.geometry.attributes.position.needsUpdate = true;
    }

    const coilLight = new THREE.PointLight(0xa855f7, 2.2, 1.8);
    coilLight.position.set(coilPos.x, 0.28, coilPos.z);
    expRoot.add(coilLight);

    const tubeRoot = new THREE.Group();
    const tubeHome = new THREE.Vector3(0.24, 0.02, 0.14);
    tubeRoot.position.copy(tubeHome);
    expRoot.add(tubeRoot);

    const neonGlassMat = new THREE.MeshPhongMaterial({
      color: 0xe2e8f0,
      emissive: 0x000000,
      emissiveIntensity: 0,
      transparent: true,
      opacity: 0.65,
      shininess: 100,
    });
    const neonGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.22, 16), neonGlassMat);
    neonGlass.rotation.z = Math.PI / 2;
    tubeRoot.add(neonGlass);

    const neonCoreMat = new THREE.MeshBasicMaterial({ color: 0xff4500, transparent: true, opacity: 0.05 });
    const neonCore = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.19, 12), neonCoreMat);
    neonCore.rotation.z = Math.PI / 2;
    tubeRoot.add(neonCore);

    const capMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    for (const cx of [-0.115, 0.115]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.016, 14), capMat);
      cap.rotation.z = Math.PI / 2;
      cap.position.x = cx;
      tubeRoot.add(cap);
    }

    const neonLight = new THREE.PointLight(0xff4500, 0, 0.9);
    tubeRoot.add(neonLight);

    const neonGrabbable = {
      root: tubeRoot,
      homeLocalPos: tubeHome.clone(),
      homeLocalQuat: new THREE.Quaternion(),
      isHeld: false,
      isHovered: false,
      beginHold() { this.isHeld = true; },
      endHold() {
        this.isHeld = false;
        this.root.position.copy(this.homeLocalPos);
        this.root.quaternion.copy(this.homeLocalQuat);
      },
    };

    let explainedWireless = false;

    return {
      containers: [],
      grabbables: [neonGrabbable],
      clickables: [swBtn],
      update() {
        arcMain.line.visible = powerOn;
        arcGlow.line.visible = powerOn;

        const dTube = tubeRoot.position.distanceTo(terminalWorld);
        const fieldStrength = powerOn ? THREE.MathUtils.clamp(1 - (dTube - 0.12) / 0.34, 0, 1) : 0;

        if (powerOn) {
          const targetEnd = gndSphere.position.clone().add(new THREE.Vector3(0.02, 0.01, 0));
          updateArc(arcMain, terminalWorld, targetEnd, 0.026);
          updateArc(arcGlow, terminalWorld, targetEnd, 0.036);
          coilLight.intensity = 1.6 + Math.random() * 1.4;

          if (fieldStrength > 0.25) {
            arcTube.line.visible = true;
            updateArc(arcTube, terminalWorld, tubeRoot.position, 0.018);
            if (!explainedWireless && fieldStrength > 0.55) {
              explainedWireless = true;
              board.show(
                'უსადენო ენერგიის გადაცემა (ნეონის ნათება)',
                'Ne + e⁻ (მაღალი ველი) → Ne* → Ne + hν (ნარინჯისფერი)',
                'ტესლას კოჭის ცვლადი ელექტრული ველი აჩქარებს ნეონის ატომებს მილში, იწვევს გაზის იონიზაციას და კაშკაშა ნარინჯისფერ ნათებას ყოველგვარი სადენის გარეშე!'
              );
            }
          } else {
            arcTube.line.visible = false;
          }
        } else {
          arcTube.line.visible = false;
          coilLight.intensity = 0;
        }

        neonGlassMat.emissive.setHex(0xff3b00);
        neonGlassMat.emissiveIntensity = fieldStrength * 1.8;
        neonCoreMat.opacity = 0.06 + fieldStrength * 0.92;
        neonLight.intensity = fieldStrength * 2.4;
      },
      dispose() {
        arcMain.line.geometry.dispose();
        arcGlow.line.geometry.dispose();
        arcTube.line.geometry.dispose();
      },
    };
  }

  function selectExperiment(index) {
    if (index < 0 || index >= CATALOG.length) return;
    currentIndex = index;
    heldByHand.Left = null;
    heldByHand.Right = null;
    mouseHeld = null;

    if (activeExp) {
      activeExp.dispose();
      desk.remove(activeExp.root);
      activeExp = null;
    }
    foamPool.clear();
    board.showFooter('');

    navButtons.forEach((btn, i) => {
      if (i < CATALOG.length) {
        btn.userData.baseColor = i === index ? 0x10b981 : 0xe2e8f0;
        btn.material.color.setHex(btn.userData.baseColor);
      }
    });

    const expRoot = new THREE.Group();
    desk.add(expRoot);

    let built;
    if (index === 0) built = buildToothpaste(expRoot);
    else if (index === 1) built = buildFlameTest(expRoot);
    else if (index === 2) built = buildAlkaliMetals(expRoot);
    else built = buildTeslaCoil(expRoot);

    activeExp = { root: expRoot, ...built };
  }

  function updateGazeNav(dt) {
    vr.head.updateMatrixWorld();
    const origin = vr.head.getWorldPosition(new THREE.Vector3());
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(vr.head.quaternion).normalize();
    gazeRaycaster.set(origin, dir);

    const hits = gazeRaycaster.intersectObjects(navButtons, false);
    if (hits.length > 0 && hits[0].distance < 2.2) {
      const btn = hits[0].object;
      btn.material.color.setHex(0x38bdf8);

      if (gazeTarget !== btn) {
        gazeTarget = btn;
        gazeTimer = 0;
        gazeLocked = false;
      }

      if (!gazeLocked) {
        gazeTimer += dt;
        const progress = Math.min(1, gazeTimer / GAZE_DWELL_SECONDS);
        vr.setGazeProgress?.(progress);
        if (progress >= 1) {
          gazeLocked = true;
          vr.setGazeProgress?.(0);
          btn.userData.onSelect?.();
        }
      }
    } else {
      gazeTimer = Math.max(0, gazeTimer - dt * 2.0);
      if (gazeTimer <= 0) {
        gazeTarget = null;
        gazeLocked = false;
      }
      vr.setGazeProgress?.(gazeTimer / GAZE_DWELL_SECONDS);
    }
  }

  function updateHands(dt) {
    const slots = [
      { side: 'Left', slot: hands.left, mesh: handMeshL },
      { side: 'Right', slot: hands.right, mesh: handMeshR },
    ];

    const items = activeExp ? activeExp.grabbables : [];
    for (const it of items) it.isHovered = false;

    for (const btn of navButtons) {
      btn.material.color.setHex(btn.userData.baseColor);
    }

    updateGazeNav(dt);

    for (const { side, slot, mesh } of slots) {
      const pose = mesh.update(slot, vr.head);
      if (!pose) {
        if (heldByHand[side]) {
          heldByHand[side].endHold();
          heldByHand[side] = null;
        }
        prevPinch[side] = false;
        fistHoldTime[side] = 0;
        fistTriggered[side] = false;
        continue;
      }

      // Hold closed fist + palm up for ~0.45s to cycle between fixed viewpoint stations (normal / closeup / left / right)
      if (slot.fistPalmUp && !heldByHand[side]) {
        fistHoldTime[side] += dt;
        if (fistHoldTime[side] >= 0.45 && !fistTriggered[side]) {
          fistTriggered[side] = true;
          vr.cycleFixedStation?.();
        }
      } else {
        fistHoldTime[side] = 0;
        fistTriggered[side] = false;
      }

      const { pinchWorld, rayOrigin, rayDir } = pose;
      const justPinched = slot.pinch && !prevPinch[side];
      const justReleased = !slot.pinch && prevPinch[side];
      prevPinch[side] = slot.pinch;

      fingerRaycaster.set(rayOrigin, rayDir);
      const navHits = fingerRaycaster.intersectObjects(navButtons, false);
      if (navHits.length > 0 && navHits[0].distance < 1.3) {
        mesh.pointerDot.visible = true;
        mesh.pointerDot.position.copy(navHits[0].point);
        navHits[0].object.material.color.setHex(0x38bdf8);
        if (justPinched && !heldByHand[side]) {
          navHits[0].object.userData.onSelect?.();
          continue;
        }
      } else {
        mesh.pointerDot.visible = false;
      }

      if (justPinched && !heldByHand[side] && activeExp?.clickables) {
        for (const sw of activeExp.clickables) {
          if (pinchWorld.distanceTo(sw.getWorldPosition(new THREE.Vector3())) < 0.14) {
            sw.userData?.onPress?.();
          }
        }
      }

      if (justReleased && heldByHand[side]) {
        heldByHand[side].endHold();
        heldByHand[side] = null;
      }

      if (heldByHand[side]) {
        const target = heldByHand[side];
        const localTarget = desk.worldToLocal(pinchWorld.clone());
        localTarget.y = Math.max(0.03, localTarget.y);

        target.root.position.lerp(localTarget, 0.36);

        let autoPourTilt = 0;
        if (target.isOver && activeExp?.containers) {
          for (const c of activeExp.containers) {
            if (c !== target && target.isOver(c)) {
              autoPourTilt = 1.42;
              break;
            }
          }
        }

        if (slot.points && slot.points.length >= 18) {
          const wrist = slot.points[0];
          const indexMcp = slot.points[5];
          const pinkyMcp = slot.points[17];

          // Signed horizontal span preserves natural wrist rotation direction when turning hand over
          const dx = (pinkyMcp.x - indexMcp.x) * hands.aspect;
          const dy = pinkyMcp.y - indexMcp.y;
          const roll = Math.atan2(dy, dx);

          const verticalSpan = wrist.y - indexMcp.y;
          const forwardTilt = THREE.MathUtils.clamp((0.20 - verticalSpan) * 4.2, -0.35, 1.8);

          const basePitch = target.holdStyle === 'wand' ? -0.45 : 0;
          const combinedRoll = autoPourTilt !== 0 ? autoPourTilt : -roll * 0.85;
          const targetQuat = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(basePitch - forwardTilt, 0, combinedRoll, 'YXZ')
          );
          target.root.quaternion.slerp(targetQuat, 0.35);
        }
        continue;
      }

      let closest = null;
      let bestD = 0.20;
      for (const it of items) {
        if (it.isHeld) continue;
        const iWorld = it.root.getWorldPosition(new THREE.Vector3());
        let d = pinchWorld.distanceTo(iWorld);
        if (it.tip) {
          const midWorld = iWorld.clone().lerp(it.tip.getWorldPosition(new THREE.Vector3()), 0.5);
          d = Math.min(d, pinchWorld.distanceTo(midWorld));
        }
        if (d < bestD) {
          bestD = d;
          closest = it;
        }
      }
      if (closest) {
        closest.isHovered = true;
        if (justPinched) {
          heldByHand[side] = closest;
          closest.beginHold();
        }
      }
    }
  }

  return {
    group,
    setMode() { },
    enter() {
      vr.scene.background = new THREE.Color('#e2ecf5');
      vr.applyStation('normal');
      selectExperiment(0);
    },
    leave() {
      labAudio.stopAll();
      vr.setGazeProgress?.(0);
      if (activeExp) {
        activeExp.dispose();
        desk.remove(activeExp.root);
        activeExp = null;
      }
      foamPool.clear();
    },
    update(time, dt) {
      updateHands(dt);
      if (activeExp) {
        activeExp.update(dt, time);
        let inspected = null;
        for (const c of activeExp.containers) {
          if (c.isHeld) { inspected = c; break; }
        }
        if (!inspected) {
          for (const c of activeExp.containers) {
            if (c.isHovered) { inspected = c; break; }
          }
        }
        board.showFooter(inspected ? `${inspected.label}: ${inspected.mix.describe()}` : '');
      }
      foamPool.update(dt);
    },
  };
}