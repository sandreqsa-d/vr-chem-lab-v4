// js/experiment.js — Fast Rim-Outlined Dark Hands, Cross-Hand Point+Click & Simultaneous Dual-Hand Lab Controls
import * as THREE from "../vendor/three.module.min.js";
import { hands } from "./hands.js";
import { ChemicalMix, Reaction } from "./chemicalMix.js";
import { ContainerSpec, LabContainer, FoamSystem } from "./containers.js";
import { labAudio } from "./labAudio.js";

const TABLE_Y = 0.8;

const FINGER_CHAINS = [
  [0, 1, 2, 3, 4],
  [0, 5, 6, 7, 8],
  [0, 9, 10, 11, 12],
  [0, 13, 14, 15, 16],
  [0, 17, 18, 19, 20],
];

function makeSoftDotTexture() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.45, "rgba(255,255,255,0.65)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const SOFT_DOT = makeSoftDotTexture();

function createCelDarkHandMaterial() {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x525b69),
    roughness: 0.45,
    metalness: 0.1,
    transparent: true,
    opacity: 0.82,
  });

  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <dithering_fragment>",
      `
      float rim = 1.0 - max(dot(normalize(vNormal), vec3(0.0, 0.0, 1.0)), 0.0);
      if (rim > 0.62) {
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.02, 0.03, 0.05), smoothstep(0.62, 0.82, rim));
        gl_FragColor.a = mix(gl_FragColor.a, 0.96, smoothstep(0.62, 0.82, rim));
      }
      #include <dithering_fragment>
      `,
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
      color: 0x475569,
      transparent: true,
      opacity: 0.32,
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
        const mesh = new THREE.Mesh(
          new THREE.CylinderGeometry(rTop, rBot, 1, 10),
          this.skinMat,
        );
        this.group.add(mesh);
        this.segments.push({ a: chain[s], b: chain[s + 1], mesh });
      }
      for (let s = 1; s < chain.length; s++) {
        const t = s / (chain.length - 1);
        const r = THREE.MathUtils.lerp(baseR, baseR * 0.66, t);
        const cap = new THREE.Mesh(
          new THREE.SphereGeometry(r, 10, 10),
          this.skinMat,
        );
        this.group.add(cap);
        this.jointCaps.push({ idx: chain[s], mesh: cap });
      }
    }

    // Smooth rounded ellipsoid palm (replaces sharp rectangular box)
    const palmGeo = new THREE.SphereGeometry(0.044, 14, 12);
    palmGeo.scale(0.95, 1.05, 0.34);
    this.palmMesh = new THREE.Mesh(palmGeo, this.skinMat);
    this.group.add(this.palmMesh);

    this.wristCuff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.035, 1, 12),
      this.cuffMat,
    );
    this.group.add(this.wristCuff);

    const rayGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -0.75),
    ]);
    this.pointerLine = new THREE.Line(
      rayGeo,
      new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.45,
      }),
    );
    this.group.add(this.pointerLine);

    this.pointerDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.008, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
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

    if (slot.pinch) {
      this.skinMat.color.setHex(0x10b981);
      this.pointerDot.material.color.setHex(0x10b981);
    } else {
      this.skinMat.color.setHex(0x525b69);
      this.pointerDot.material.color.setHex(0x38bdf8);
    }

    const lm0 = slot.points[0];
    const reach = THREE.MathUtils.lerp(
      0.88,
      0.48,
      THREE.MathUtils.clamp(slot.depth, 0, 1),
    );
    const vx = (lm0.x - 0.5) * 2 * hands.tanX() * reach;
    const vy = (0.5 - lm0.y) * 2 * hands.tanY() * reach;
    const targetWrist = new THREE.Vector3(vx, vy, -reach).applyMatrix4(
      cam.matrixWorld,
    );

    if (!this._hasAnchor) {
      this._smoothAnchor.copy(targetWrist);
      this._hasAnchor = true;
    } else {
      this._smoothAnchor.lerp(targetWrist, 0.35);
    }

    const camQuat = cam.getWorldQuaternion(new THREE.Quaternion());
    const handScale = 0.43;
    const offset = new THREE.Vector3();

    for (let i = 0; i < 21; i++) {
      const p = slot.points[i];
      offset.set(
        (p.x - lm0.x) * hands.aspect * handScale,
        -(p.y - lm0.y) * handScale,
        ((p.z || 0) - (lm0.z || 0)) * handScale * 0.85,
      );
      offset.applyQuaternion(camQuat);
      this._pts[i].copy(this._smoothAnchor).add(offset);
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

    const palmCenter = new THREE.Vector3()
      .addVectors(p0, p9)
      .multiplyScalar(0.5);
    const palmUp = new THREE.Vector3().subVectors(p9, p0).normalize();
    const palmAcross = new THREE.Vector3().subVectors(p17, p5).normalize();
    const palmNormal = new THREE.Vector3()
      .crossVectors(palmAcross, palmUp)
      .normalize();
    const orthoAcross = new THREE.Vector3()
      .crossVectors(palmUp, palmNormal)
      .normalize();
    const palmMat = new THREE.Matrix4().makeBasis(
      orthoAcross,
      palmUp,
      palmNormal,
    );

    this.palmMesh.position.copy(palmCenter);
    this.palmMesh.quaternion.setFromRotationMatrix(palmMat);

    const cuffEnd = p0.clone().addScaledVector(palmUp, -0.055);
    this._mid.addVectors(p0, cuffEnd).multiplyScalar(0.5);
    this.wristCuff.position.copy(this._mid);
    this.wristCuff.scale.set(1, 0.055, 1);
    this.wristCuff.quaternion.setFromUnitVectors(this._up, palmUp);

    const p6 = this._pts[6];
    const p8 = this._pts[8];
    const rayDir = new THREE.Vector3().subVectors(p8, p6).normalize();
    this.pointerLine.position.copy(p8);
    this.pointerLine.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 0, -1),
      rayDir,
    );

    const pinchWorld = new THREE.Vector3()
      .addVectors(this._pts[4], p8)
      .multiplyScalar(0.5);
    return { pinchWorld, rayOrigin: p8.clone(), rayDir };
  }
}

class ParticleEmitter3D {
  constructor(
    parent,
    {
      max = 80,
      additive = true,
      size = 0.04,
      life = 0.35,
      speed = 0.5,
      spread = 0.15,
      gravity = 0,
      color = new THREE.Color(1, 1, 1),
      opacity = 0.85,
    } = {},
  ) {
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
    geo.setAttribute("position", new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this.colors, 3));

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
      const p =
        this.pool.find((x) => !x.alive) ||
        this.pool[Math.floor(Math.random() * this.max)];
      p.alive = true;
      p.age = 0;
      p.maxAge = this.life * (0.75 + 0.5 * Math.random());
      p.pos.copy(customPos || this.origin);
      p.pos.x += (Math.random() - 0.5) * 0.012;
      p.pos.z += (Math.random() - 0.5) * 0.012;
      p.vel.set(
        (Math.random() - 0.5) * this.spread,
        this.speed * (0.8 + 0.4 * Math.random()),
        (Math.random() - 0.5) * this.spread,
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

function createTextSprite(
  text,
  { color = "#f8fafc", fontSize = 26, width = 512, height = 96 } = {},
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = color;
  ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, width / 2, height / 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return new THREE.Mesh(
    new THREE.PlaneGeometry(width / 1600, height / 1600),
    mat,
  );
}

class InfoBoard3D {
  constructor(parent, localPos) {
    this.root = new THREE.Group();
    this.root.position.copy(localPos);
    parent.add(this.root);

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(0.96, 0.56, 0.018),
      new THREE.MeshLambertMaterial({ color: 0x1e293b }),
    );
    this.root.add(frame);

    this.canvas = document.createElement("canvas");
    this.canvas.width = 960;
    this.canvas.height = 540;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 0.52),
      new THREE.MeshBasicMaterial({ map: this.tex }),
    );
    screen.position.z = 0.01;
    this.root.add(screen);

    const legMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    for (const x of [-0.34, 0.34]) {
      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(0.024, 0.14, 0.02),
        legMat,
      );
      leg.position.set(x, -0.32, -0.01);
      this.root.add(leg);
      const foot = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.01, 0.12),
        legMat,
      );
      foot.position.set(x, -0.385, 0);
      this.root.add(foot);
    }

    this._introTitle = "";
    this._introBody = "";
    this._title = "";
    this._highlight = "";
    this._body = "";
    this._footer = "";
  }

  setIntro(title, body) {
    this._introTitle = title;
    this._introBody = body;
    this.showIntro();
  }

  showIntro() {
    this.show(this._introTitle, "", this._introBody);
  }

  show(title, highlight, body) {
    if (
      this._title === title &&
      this._highlight === highlight &&
      this._body === body
    )
      return;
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
    for (const para of text.split("\n")) {
      if (!para.trim()) {
        out.push("");
        continue;
      }
      let line = "";
      for (const word of para.split(" ")) {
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
    const ctx = this.canvas.getContext("2d");
    const W = this.canvas.width;
    const H = this.canvas.height;

    ctx.fillStyle = "#070d19";
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, W - 20, H - 20);

    let y = 52;
    ctx.fillStyle = "#38bdf8";
    ctx.font = "800 30px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(this._title, 32, y);
    y += 40;

    if (this._highlight) {
      ctx.fillStyle = "#fde047";
      ctx.font = "700 22px system-ui, sans-serif";
      ctx.fillText(this._highlight, 32, y);
      y += 38;
    } else {
      y += 6;
    }

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "400 20px system-ui, sans-serif";
    const lines = this._wrapLines(ctx, this._body, W - 64);
    for (const line of lines) {
      if (y > H - 80) break;
      ctx.fillText(line, 32, y);
      y += 28;
    }

    if (this._footer) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.96)";
      ctx.fillRect(16, H - 64, W - 32, 48);
      ctx.fillStyle = "#34d399";
      ctx.font = "600 18px system-ui, sans-serif";
      ctx.fillText(this._footer, 30, H - 34);
    }

    this.tex.needsUpdate = true;
  }
}

export function createExperiment(vr) {
  vr.renderer.localClippingEnabled = true;

  const group = new THREE.Group();
  const desk = new THREE.Group();
  desk.position.set(0, TABLE_Y, -0.52);
  group.add(desk);

  function buildLabBench() {
    const benchW = 1.92;
    const benchD = 0.92;
    const topThick = 0.045;

    const topMesh = new THREE.Mesh(
      new THREE.BoxGeometry(benchW, topThick, benchD),
      new THREE.MeshLambertMaterial({ color: 0x162032 }),
    );
    topMesh.position.set(0, -topThick * 0.5, 0);
    desk.add(topMesh);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(benchW + 0.012, 0.016, benchD + 0.012),
      new THREE.MeshLambertMaterial({ color: 0x334155 }),
    );
    trim.position.set(0, -topThick + 0.008, 0);
    desk.add(trim);

    const legMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    for (const lx of [-0.84, 0.84]) {
      for (const lz of [-0.38, 0.38]) {
        const leg = new THREE.Mesh(
          new THREE.BoxGeometry(0.055, TABLE_Y - topThick, 0.055),
          legMat,
        );
        leg.position.set(lx, -(TABLE_Y + topThick) * 0.5, lz);
        desk.add(leg);
      }
    }
  }

  buildLabBench();

  const board = new InfoBoard3D(desk, new THREE.Vector3(0, 0.39, -0.34));
  const foamPool = new FoamSystem(group);

  const CATALOG = [
    { id: "toothpaste", label: "სპილოს კბილის პასტა" },
    { id: "flame", label: "ალის ტესტი" },
    { id: "alkali", label: "ტუტე მეტალები" },
    { id: "mixing", label: "სითხეების შერევა" },
  ];

  let currentIndex = 0;
  let activeExp = null;
  let dimmed = false;
  let dimSphere = null;

  const buttons = [];
  const extraButtons = [];
  let lightsButtonMesh = null;

  const handMeshL = new SculptedDarkHand3D(group);
  const handMeshR = new SculptedDarkHand3D(group);

  const heldByHand = { Left: null, Right: null };
  const prevPinch = { Left: false, Right: false };

  const raycaster = new THREE.Raycaster();
  let mouseHeld = null;
  const dragPlane = new THREE.Plane(
    new THREE.Vector3(0, 1, 0),
    -(TABLE_Y + 0.14),
  );

  vr.renderer.domElement.addEventListener("pointerdown", (e) => {
    if (vr.state.stereo) return;
    const ndc = new THREE.Vector2(
      (e.clientX / innerWidth) * 2 - 1,
      1 - (e.clientY / innerHeight) * 2,
    );
    vr.head.updateMatrixWorld();
    raycaster.setFromCamera(ndc, vr.head);

    const allBtns = [...buttons, ...extraButtons];
    const btnHits = raycaster.intersectObjects(allBtns, false);
    if (btnHits.length > 0) {
      btnHits[0].object.userData.onSelect?.();
      return;
    }

    if (activeExp) {
      for (const it of activeExp.grabbables) {
        const hits = raycaster.intersectObjects(it.root.children, true);
        if (hits.length > 0) {
          mouseHeld = it;
          it.beginHold();
          dragPlane.constant = -(
            it.root.getWorldPosition(new THREE.Vector3()).y + 0.05
          );
          break;
        }
      }
    }
  });

  window.addEventListener("pointermove", (e) => {
    if (!mouseHeld) return;
    const ndc = new THREE.Vector2(
      (e.clientX / innerWidth) * 2 - 1,
      1 - (e.clientY / innerHeight) * 2,
    );
    vr.head.updateMatrixWorld();
    raycaster.setFromCamera(ndc, vr.head);
    const hitPt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(dragPlane, hitPt)) {
      const localPt = desk.worldToLocal(hitPt);
      localPt.x = THREE.MathUtils.clamp(localPt.x, -0.75, 0.75);
      localPt.z = THREE.MathUtils.clamp(localPt.z, -0.35, 0.35);
      mouseHeld.root.position.lerp(localPt, 0.65);
      if (activeExp?.containers) {
        let overAny = false;
        for (const c of activeExp.containers) {
          if (c !== mouseHeld && mouseHeld.isOver?.(c)) {
            overAny = true;
            break;
          }
        }
        mouseHeld.root.rotation.z = THREE.MathUtils.lerp(
          mouseHeld.root.rotation.z,
          overAny ? 1.45 : 0,
          0.25,
        );
      }
    }
  });

  window.addEventListener("pointerup", () => {
    if (mouseHeld) {
      mouseHeld.endHold();
      mouseHeld = null;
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
        }),
      );
      dimSphere.renderOrder = 1;
      vr.head.add(dimSphere);
    }
    dimSphere.material.opacity = dimmed ? 0.65 : 0;
    dimSphere.visible = dimmed;
    vr.scene.background = new THREE.Color(dimmed ? "#030509" : "#080d17");
    if (lightsButtonMesh) {
      lightsButtonMesh.material.color.setHex(dimmed ? 0x38bdf8 : 0xfbbf24);
      lightsButtonMesh.userData.updateLabel?.(
        dimmed ? "განათება: დაბ." : "განათება: ჩართ.",
      );
    }
  }

  function buildConsole() {
    const center = new THREE.Vector3(-0.5, 0.16, 0.19);
    const standMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });

    const foot = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.01, 0.14),
      standMat,
    );
    foot.position.set(center.x, 0.005, center.z - 0.02);
    desk.add(foot);

    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.15, 0.03),
      standMat,
    );
    post.position.set(center.x, 0.08, center.z);
    desk.add(post);

    const face = new THREE.Group();
    face.position.copy(center);
    face.rotation.set(
      THREE.MathUtils.degToRad(48),
      THREE.MathUtils.degToRad(24),
      0,
      "YXZ",
    );
    desk.add(face);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.018, 0.39),
      new THREE.MeshLambertMaterial({ color: 0x334155 }),
    );
    body.position.y = -0.01;
    face.add(body);

    const bezel = new THREE.Mesh(
      new THREE.BoxGeometry(0.51, 0.004, 0.36),
      new THREE.MeshLambertMaterial({ color: 0x070d19 }),
    );
    face.add(bezel);

    const header = createTextSprite(
      "მიუთითეთ თითით და დააწკაპუნეთ მეორე ხელით",
      { color: "#38bdf8", fontSize: 19, width: 560, height: 56 },
    );
    header.rotation.x = -Math.PI / 2;
    header.position.set(0, 0.005, -0.145);
    face.add(header);

    function makeConsoleButton(label, pos, size, hexColor, onPress) {
      const btnMat = new THREE.MeshLambertMaterial({ color: hexColor });
      const btn = new THREE.Mesh(
        new THREE.BoxGeometry(size.x, size.y, size.z),
        btnMat,
      );
      btn.position.copy(pos);
      btn.userData.baseColor = hexColor;
      face.add(btn);

      const lblMesh = createTextSprite(label, {
        color: "#090f1d",
        fontSize: 20,
        width: 440,
        height: 64,
      });
      lblMesh.rotation.x = -Math.PI / 2;
      lblMesh.position.set(pos.x, pos.y + size.y * 0.5 + 0.0015, pos.z);
      face.add(lblMesh);

      btn.userData.onSelect = () => {
        btn.position.y = pos.y - 0.004;
        setTimeout(() => (btn.position.y = pos.y), 180);
        onPress();
      };
      btn.userData.updateLabel = (newText) => {
        const c = lblMesh.material.map.image;
        const ctx = c.getContext("2d");
        ctx.clearRect(0, 0, c.width, c.height);
        ctx.fillStyle = "#090f1d";
        ctx.font = "700 20px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(newText, c.width / 2, c.height / 2);
        lblMesh.material.map.needsUpdate = true;
      };
      return btn;
    }

    CATALOG.forEach((item, i) => {
      const col = i % 2 === 0 ? -0.125 : 0.125;
      const rowZ = -0.072 + Math.floor(i / 2) * 0.072;
      const btn = makeConsoleButton(
        item.label,
        new THREE.Vector3(col, 0.008, rowZ),
        new THREE.Vector3(0.23, 0.014, 0.056),
        0xe2e8f0,
        () => selectExperiment(i),
      );
      buttons.push(btn);
    });

    const resetBtn = makeConsoleButton(
      "განახლება (RESET)",
      new THREE.Vector3(-0.125, 0.008, 0.128),
      new THREE.Vector3(0.23, 0.014, 0.056),
      0xf87171,
      () => selectExperiment(currentIndex),
    );
    extraButtons.push(resetBtn);

    lightsButtonMesh = makeConsoleButton(
      "განათება: ჩართ.",
      new THREE.Vector3(0.125, 0.008, 0.128),
      new THREE.Vector3(0.23, 0.014, 0.056),
      0xfbbf24,
      () => setDimmed(!dimmed),
    );
    extraButtons.push(lightsButtonMesh);
  }

  // ---- 1. სპილოს კბილის პასტა ----
  function buildToothpaste(expRoot) {
    board.setIntro(
      "სპილოს კბილის პასტა (Elephant Toothpaste)",
      "1. აიღეთ კალიუმის იოდიდის (KI კატალიზატორი) ჭიქა.\n" +
        "2. მიიტანეთ მაღალი ცილინდრის თავზე და დახარეთ ჩასასხმელად.\n\n" +
        "დააკვირდით ზოლებიანი ქაფის ამოფრქვევასა და სითბოს გამოყოფას!",
    );

    const containers = [];
    const trayMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const tray = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.008, 0.38),
      trayMat,
    );
    tray.position.set(0, 0.004, -0.04);
    expRoot.add(tray);

    for (const [rx, rz, sx, sz] of [
      [0, -0.23, 0.6, 0.008],
      [0, 0.15, 0.6, 0.008],
      [-0.3, -0.04, 0.008, 0.38],
      [0.3, -0.04, 0.008, 0.38],
    ]) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.026, sz), trayMat);
      rim.position.set(rx, 0.013, rz);
      expRoot.add(rim);
    }

    let started = false;
    const cylSpec = ContainerSpec.Cylinder;
    const cylY = 0.008 + cylSpec.wall + cylSpec.length * 0.5;
    const cylinder = new LabContainer({
      spec: cylSpec,
      label: "30% H2O2 + საპონი",
      mix: ChemicalMix.peroxideWithSoap(140),
      parent: expRoot,
      localPos: new THREE.Vector3(0, cylY, -0.06),
      grabbable: false,
      onReaction: (r) => {
        if (r === Reaction.Decomposition && !started) {
          started = true;
          board.show(
            "კატალიზური დაშლა — სპილოს კბილის პასტა!",
            "2 H2O2(aq) → 2 H2O(l) + O2(g)   [კატალიზატორი: I-]",
            "იოდიდის იონები აჩქარებენ წყალბადის ზეჟანგის დაშლას წყლად და ჟანგბადად. საპონი იჭერს ჟანგბადს მილიარდობით ბუშტუკში და წარმოქმნის ცხელ ქაფს.",
          );
        }
      },
    });
    cylinder.catchRadius = 0.15;
    cylinder.foamPalette = [
      new THREE.Color(0.96, 0.26, 0.45),
      new THREE.Color(1.0, 0.83, 0.22),
      new THREE.Color(0.26, 0.56, 1.0),
      new THREE.Color(0.36, 0.86, 0.42),
      new THREE.Color(0.98, 0.97, 0.94),
    ];
    containers.push(cylinder);

    const bSpec = ContainerSpec.Beaker;
    const beaker = new LabContainer({
      spec: bSpec,
      label: "KI კატალიზატორი",
      mix: ChemicalMix.potassiumIodide(55),
      parent: expRoot,
      localPos: new THREE.Vector3(0.34, bSpec.wall + bSpec.length * 0.5, 0.16),
      grabbable: true,
    });
    beaker.returnHomeOnRelease = true;
    containers.push(beaker);

    const zoneMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    });
    const zone = new THREE.Mesh(
      new THREE.RingGeometry(0.04, 0.14, 24),
      zoneMat,
    );
    zone.rotation.x = -Math.PI / 2;
    zone.position.set(0, cylY + cylSpec.length * 0.5 + 0.01, -0.06);
    zone.visible = false;
    expRoot.add(zone);

    const steam = new ParticleEmitter3D(expRoot, {
      max: 65,
      additive: false,
      size: 0.065,
      life: 2.0,
      speed: 0.12,
      spread: 0.18,
      color: new THREE.Color(0.95, 0.97, 1.0),
      opacity: 0.35,
    });
    steam.origin.set(0, cylY + cylSpec.length * 0.5 + 0.02, -0.06);

    const glow = new THREE.PointLight(0xff7722, 0, 0.85);
    glow.position.set(0, cylY + cylSpec.length * 0.5 + 0.04, -0.02);
    expRoot.add(glow);

    return {
      containers,
      grabbables: [beaker],
      update(dt) {
        for (const c of containers) c.update(dt, containers, foamPool);
        zone.visible = !started && beaker.isHeld;
        if (zone.visible)
          zoneMat.opacity = beaker.isOver(cylinder) ? 0.65 : 0.28;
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

  // ---- 2. ალის ტესტი (Cu, Li, Na, K, Mg) ----
  function buildFlameTest(expRoot) {
    board.setIntro(
      "ალის ტესტი (ორივე ხელით შერევა)",
      "1. ორივე ხელით შეგიძლიათ აიღოთ სხვადასხვა მეტალის მარყუჟი (Cu, Li, Na, K, Mg).\n" +
        "2. მიიტანეთ ჯერ ერთი, შემდეგ მეორე — ან ორივე ერთად ჩადეთ ალში ფერების შესარევად!",
    );

    const burnerPos = new THREE.Vector3(0, 0, -0.04);
    const matDark = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const matSteel = new THREE.MeshPhongMaterial({
      color: 0x94a3b8,
      shininess: 70,
    });

    const heatMat = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.006, 0.24),
      matDark,
    );
    heatMat.position.set(burnerPos.x, 0.003, burnerPos.z);
    expRoot.add(heatMat);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.046, 0.052, 0.014, 18),
      matDark,
    );
    base.position.set(burnerPos.x, 0.013, burnerPos.z);
    expRoot.add(base);

    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.011, 0.11, 16),
      matSteel,
    );
    barrel.position.set(burnerPos.x, 0.075, burnerPos.z);
    expRoot.add(barrel);

    const gasHose = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.005, 0.24, 8),
      new THREE.MeshLambertMaterial({ color: 0xf97316 }),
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
      color: new THREE.Color(0.35, 0.55, 1.0),
      opacity: 0.85,
    });
    flameParticles.rate = 130;

    const coreParticles = new ParticleEmitter3D(flameBase, {
      max: 45,
      additive: true,
      size: 0.024,
      life: 0.14,
      speed: 0.32,
      spread: 0.025,
      color: new THREE.Color(0.45, 0.75, 1.0),
      opacity: 0.9,
    });
    coreParticles.rate = 70;

    const glowMat = new THREE.SpriteMaterial({
      map: SOFT_DOT,
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.35,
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
      {
        sym: "Cu",
        name: "სპილენძი (Cu)",
        salt: "CuCl2",
        colour: "ზურმუხტისფერი მწვანე",
        hex: 0x10b981,
        powder: 0x2dd4bf,
        sci: "სპილენძის იონები ასხივებენ მწვანე სინათლეს (~510–530 ნმ).",
      },
      {
        sym: "Li",
        name: "ლითიუმი (Li)",
        salt: "LiCl",
        colour: "ჟოლოსფერი წითელი",
        hex: 0xf43f5e,
        powder: 0xf8fafc,
        sci: "ლითიუმი იძლევა მკვეთრ წითელ სპექტრულ ხაზს (671 ნმ).",
      },
      {
        sym: "Na",
        name: "ნატრიუმი (Na)",
        salt: "NaCl",
        colour: "კაშკაშა ყვითელი",
        hex: 0xfacc15,
        powder: 0xf8fafc,
        sci: "ნატრიუმი ასხივებს ინტენსიურ ყვითელ სინათლეს (589 ნმ).",
      },
      {
        sym: "K",
        name: "კალიუმი (K)",
        salt: "KCl",
        colour: "იასამნისფერი",
        hex: 0xc084fc,
        powder: 0xf8fafc,
        sci: "კალიუმი იძლევა ღია იასამნისფერ ალს (766 ნმ და 404 ნმ).",
      },
      {
        sym: "Mg",
        name: "მაგნიუმი (Mg)",
        salt: "Mg",
        colour: "კაშკაშა თეთრი ნათება",
        hex: 0xffffff,
        powder: 0xd1d5db,
        sci: "მაგნიუმი იწვის თვალისმომჭრელი თეთრი ულტრაიისფერი-თეთრი ალის ნათებით.",
      },
    ];

    const holderPos = new THREE.Vector3(0.35, 0, 0.15);
    const holder = new THREE.Mesh(
      new THREE.BoxGeometry(0.33, 0.04, 0.06),
      new THREE.MeshLambertMaterial({ color: 0x334155 }),
    );
    holder.position.set(holderPos.x, 0.02, holderPos.z);
    expRoot.add(holder);

    const loops = [];
    SAMPLES.forEach((s, i) => {
      const x = holderPos.x - 0.12 + i * 0.06;
      const lbl = createTextSprite(s.sym, {
        color: "#f8fafc",
        fontSize: 30,
        width: 96,
        height: 64,
      });
      lbl.position.set(x, 0.02, holderPos.z + 0.032);
      expRoot.add(lbl);

      const root = new THREE.Group();
      const homePos = new THREE.Vector3(x, 0.075, holderPos.z);
      root.position.copy(homePos);
      expRoot.add(root);

      const handle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.008, 0.008, 0.09, 10),
        new THREE.MeshLambertMaterial({ color: 0x78350f }),
      );
      root.add(handle);

      const wire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0018, 0.0018, 0.09, 6),
        matSteel,
      );
      wire.position.y = 0.09;
      root.add(wire);

      const tipMat = new THREE.MeshStandardMaterial({
        color: s.powder,
        emissive: 0x000000,
        roughness: 0.3,
      });
      const tip = new THREE.Mesh(
        new THREE.SphereGeometry(0.0075, 10, 10),
        tipMat,
      );
      tip.position.y = 0.138;
      root.add(tip);

      loops.push({
        sample: s,
        holdStyle: "wand",
        root,
        tip,
        tipMat,
        homeLocalPos: homePos.clone(),
        homeLocalQuat: new THREE.Quaternion(),
        isHeld: false,
        isHovered: false,
        beginHold() {
          this.isHeld = true;
        },
        endHold() {
          this.isHeld = false;
          this.root.position.copy(this.homeLocalPos);
          this.root.quaternion.copy(this.homeLocalQuat);
        },
      });
    });

    let currentColor = new THREE.Color(0x3b82f6);
    let shownKey = "";
    let inFlameTimer = 0;

    return {
      containers: [],
      grabbables: loops,
      update(dt, time) {
        const flameWorld = flameBase
          .getWorldPosition(new THREE.Vector3())
          .add(new THREE.Vector3(0, 0.06, 0));
        const activeSamples = [];

        for (const lp of loops) {
          const tipWorld = lp.tip.getWorldPosition(new THREE.Vector3());
          const d = tipWorld.distanceTo(flameWorld);
          if (d < 0.12) {
            activeSamples.push(lp.sample);
          }
        }

        const targetColor = new THREE.Color(0x3b82f6);
        if (activeSamples.length === 1) {
          targetColor.setHex(activeSamples[0].hex);
        } else if (activeSamples.length >= 2) {
          targetColor
            .setHex(activeSamples[0].hex)
            .lerp(new THREE.Color(activeSamples[1].hex), 0.5);
        }

        currentColor.lerp(targetColor, 1 - Math.exp(-6 * dt));

        const flicker = 0.88 + 0.14 * Math.sin(time * 28) * Math.cos(time * 19);
        flameParticles.color.copy(currentColor);
        flameParticles.rate = activeSamples.length > 0 ? 195 : 130;
        flameParticles.update(dt);
        coreParticles.update(dt);

        glowMat.color.copy(currentColor);
        glowMat.opacity = (activeSamples.length > 0 ? 0.58 : 0.25) * flicker;
        glowSprite.scale.setScalar(
          (activeSamples.length > 0 ? 0.4 : 0.26) * flicker,
        );

        flameLight.color.copy(currentColor);
        flameLight.intensity = (activeSamples.length > 0 ? 2.8 : 0.9) * flicker;

        for (const lp of loops) {
          const hot = activeSamples.includes(lp.sample);
          lp.tipMat.color.lerp(
            new THREE.Color(hot ? lp.sample.hex : lp.sample.powder),
            0.18,
          );
          lp.tipMat.emissive.setHex(hot ? lp.sample.hex : 0x000000);
          lp.tipMat.emissiveIntensity = hot ? 1.5 : 0;
        }

        if (activeSamples.length > 0) {
          inFlameTimer += dt;
          const key = activeSamples
            .map((s) => s.sym)
            .sort()
            .join("+");
          if (inFlameTimer > 0.3 && shownKey !== key) {
            shownKey = key;
            if (activeSamples.length >= 2) {
              const s1 = activeSamples[0];
              const s2 = activeSamples[1];
              board.show(
                `კომბინირებული ალი: ${s1.sym} + ${s2.sym}`,
                `${s1.salt} + ${s2.salt}  →  შერეული სპექტრი`,
                `ორივე მეტალის იონი ერთდროულად ასხივებს სინათლეს: ${s1.name} (${s1.colour}) და ${s2.name} (${s2.colour}).`,
              );
            } else {
              const s = activeSamples[0];
              board.show(
                `${s.name} — ალის ფერი: ${s.colour}`,
                `${s.salt}  →  ${s.colour} ალი`,
                `გაცხელებისას ელექტრონები გადადიან მაღალ ენერგეტიკულ დონეზე, უკან დაბრუნებისას კი ასხივებენ კონკრეტული ტალღის სიგრძის სინათლეს.\n${s.sci}`,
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

  // ---- 3. ტუტე მეტალები წყალში ----
  function buildAlkaliMetals(expRoot) {
    board.setIntro(
      "ტუტე მეტალები წყალში (Alkali Metals)",
      "1. აიღეთ ნატრიუმის (Na) ან კალიუმის (K) ნაჭერი (ან ორივე ერთად ორივე ხელით!).\n" +
        "2. მიიტანეთ წყლის ავზის თავზე და გაუშვით ხელი.\n\n" +
        "დააკვირდით რეაქციის სისწრაფესა და ფენოლფთალეინის გაწითლებას!",
    );

    const tankPos = new THREE.Vector3(0, 0, -0.05);
    const halfX = 0.18;
    const halfZ = 0.11;
    const tankH = 0.15;
    const waterH = 0.105;

    const tankBase = new THREE.Mesh(
      new THREE.BoxGeometry(halfX * 2 + 0.02, 0.006, halfZ * 2 + 0.02),
      new THREE.MeshLambertMaterial({ color: 0x0f172a }),
    );
    tankBase.position.set(tankPos.x, 0.003, tankPos.z);
    expRoot.add(tankBase);

    const glassMat = new THREE.MeshPhongMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.24,
      shininess: 90,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const tankWalls = new THREE.Mesh(
      new THREE.BoxGeometry(halfX * 2, tankH, halfZ * 2),
      glassMat,
    );
    tankWalls.position.set(tankPos.x, tankH * 0.5 + 0.004, tankPos.z);
    expRoot.add(tankWalls);

    const waterMat = new THREE.MeshLambertMaterial({
      color: new THREE.Color(0.62, 0.84, 1.0),
      transparent: true,
      opacity: 0.52,
    });
    const waterMesh = new THREE.Mesh(
      new THREE.BoxGeometry(halfX * 1.96, waterH, halfZ * 1.96),
      waterMat,
    );
    waterMesh.position.set(tankPos.x, waterH * 0.5 + 0.005, tankPos.z);
    expRoot.add(waterMesh);

    const zoneMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
    });
    const dropZone = new THREE.Mesh(
      new THREE.PlaneGeometry((halfX + 0.1) * 2, (halfZ + 0.1) * 2),
      zoneMat,
    );
    dropZone.rotation.x = -Math.PI / 2;
    dropZone.position.set(tankPos.x, tankH + 0.008, tankPos.z);
    dropZone.visible = false;
    expRoot.add(dropZone);

    const sparks = new ParticleEmitter3D(expRoot, {
      max: 90,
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
      max: 60,
      additive: true,
      size: 0.036,
      life: 0.22,
      speed: 0.35,
      spread: 0.08,
      color: new THREE.Color(1.0, 0.62, 0.12),
      opacity: 0.9,
    });
    const smoke = new ParticleEmitter3D(expRoot, {
      max: 60,
      additive: false,
      size: 0.055,
      life: 1.6,
      speed: 0.14,
      spread: 0.14,
      color: new THREE.Color(0.92, 0.94, 0.96),
      opacity: 0.42,
    });
    const reactLight = new THREE.PointLight(0xffaa33, 0, 1.0);
    expRoot.add(reactLight);

    let pinkness = 0;
    const activePieces = [];
    const grabbables = [];

    function spawnPiece(isSodium, dishPos) {
      const root = new THREE.Group();
      const homePos = new THREE.Vector3(dishPos.x, 0.016, dishPos.z);
      root.position.copy(homePos);
      expRoot.add(root);

      const lump = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.012, 0),
        new THREE.MeshPhongMaterial({
          color: isSodium ? 0xd1d5db : 0xc4b5fd,
          shininess: 80,
        }),
      );
      root.add(lump);

      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.011, 12, 12),
        new THREE.MeshPhongMaterial({ color: 0xf8fafc, shininess: 100 }),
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
        state: "ready",
        isHeld: false,
        isHovered: false,
        life: 0,
        duration: isSodium ? 5.2 : 3.6,
        vel: new THREE.Vector3(),
        beginHold() {
          if (this.state === "ready") this.isHeld = true;
        },
        endHold() {
          this.isHeld = false;
          if (this.state !== "ready") return;
          const p = this.root.position;
          const over =
            Math.abs(p.x - tankPos.x) < halfX + 0.15 &&
            Math.abs(p.z - tankPos.z) < halfZ + 0.15 &&
            p.y > waterH * 0.4;
          if (!over) {
            this.root.position.copy(this.homeLocalPos);
            return;
          }
          this.state = "reacting";
          this.root.position.set(
            THREE.MathUtils.clamp(
              p.x,
              tankPos.x - halfX + 0.02,
              tankPos.x + halfX - 0.02,
            ),
            waterH + 0.008,
            THREE.MathUtils.clamp(
              p.z,
              tankPos.z - halfZ + 0.02,
              tankPos.z + halfZ - 0.02,
            ),
          );
          const ang = Math.random() * Math.PI * 2;
          const spd = isSodium ? 0.18 : 0.3;
          this.vel.set(Math.cos(ang) * spd, 0, Math.sin(ang) * spd);
          sparks.emit(20, this.root.position);
          labAudio.setHiss(isSodium ? 0.35 : 0.55);

          if (isSodium) {
            board.show(
              "ნატრიუმი + წყალი",
              "2 Na(s) + 2 H2O(l) → 2 NaOH(aq) + H2(g)",
              "ნატრიუმი წყალზე მსუბუქია, დნება ბურთულად და გამოყოფილი წყალბადი ასრიალებს ზედაპირზე. წარმოქმნილი ტუტე (NaOH) ფენოლფთალეინს ჟოლოსფრად ღებავს.",
            );
          } else {
            board.show(
              "კალიუმი + წყალი",
              "2 K(s) + 2 H2O(l) → 2 KOH(aq) + H2(g)",
              "კალიუმი ბევრად უფრო აქტიურად რეაგირებს, ვიდრე ნატრიუმი — გამოყოფილი წყალბადი მყისიერად აალდება და იწვის იასამნისფერი ალით.",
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
      {
        isSodium: true,
        pos: new THREE.Vector3(0.3, 0, 0.16),
        label: "Na (ნატრიუმი)",
      },
      {
        isSodium: false,
        pos: new THREE.Vector3(0.45, 0, 0.16),
        label: "K (კალიუმი)",
      },
    ];
    for (const d of dishes) {
      const dish = new THREE.Mesh(
        new THREE.CylinderGeometry(0.038, 0.038, 0.008, 18),
        glassMat,
      );
      dish.position.set(d.pos.x, 0.004, d.pos.z);
      expRoot.add(dish);

      const oil = new THREE.Mesh(
        new THREE.CylinderGeometry(0.034, 0.034, 0.004, 18),
        new THREE.MeshBasicMaterial({
          color: 0xfde047,
          transparent: true,
          opacity: 0.45,
        }),
      );
      oil.position.set(d.pos.x, 0.005, d.pos.z);
      expRoot.add(oil);

      const lbl = createTextSprite(d.label, {
        color: "#f8fafc",
        fontSize: 22,
        width: 240,
        height: 54,
      });
      lbl.rotation.x = -Math.PI / 2;
      lbl.position.set(d.pos.x, 0.003, d.pos.z + 0.06);
      expRoot.add(lbl);

      spawnPiece(d.isSodium, d.pos);
    }

    let flash = 0;

    return {
      containers: [],
      grabbables,
      update(dt) {
        let anyHeld = false;
        let anyOver = false;
        let reactingPiece = null;

        for (const pc of activePieces) {
          if (pc.isHeld) {
            anyHeld = true;
            const p = pc.root.position;
            if (
              Math.abs(p.x - tankPos.x) < halfX + 0.15 &&
              Math.abs(p.z - tankPos.z) < halfZ + 0.15 &&
              p.y > waterH * 0.4
            ) {
              anyOver = true;
            }
          }
          if (pc.state === "reacting") {
            reactingPiece = pc;
            pc.life += dt;
            pinkness = Math.min(1, pinkness + dt * 0.12);

            if (pc.life > 0.4 && pc.lump.visible) {
              pc.lump.visible = false;
              pc.ball.visible = true;
            }

            if (Math.random() < dt * 5) {
              const ang = Math.random() * Math.PI * 2;
              const spd = pc.isSodium ? 0.18 : 0.3;
              pc.vel.set(Math.cos(ang) * spd, 0, Math.sin(ang) * spd);
            }

            pc.root.position.addScaledVector(pc.vel, dt);
            if (pc.root.position.x > tankPos.x + halfX - 0.02)
              pc.vel.x = -Math.abs(pc.vel.x);
            if (pc.root.position.x < tankPos.x - halfX + 0.02)
              pc.vel.x = Math.abs(pc.vel.x);
            if (pc.root.position.z > tankPos.z + halfZ - 0.02)
              pc.vel.z = -Math.abs(pc.vel.z);
            if (pc.root.position.z < tankPos.z - halfZ + 0.02)
              pc.vel.z = Math.abs(pc.vel.z);

            const rem = Math.max(0.25, 1 - pc.life / pc.duration);
            pc.lump.scale.setScalar(rem);
            pc.ball.scale.setScalar(rem);

            sparks.origin.copy(pc.root.position);
            reactFlame.origin.copy(pc.root.position);
            smoke.origin
              .copy(pc.root.position)
              .add(new THREE.Vector3(0, 0.015, 0));

            sparks.color.setHex(pc.isSodium ? 0xffcc44 : 0xd8b4fe);
            reactFlame.color.setHex(pc.isSodium ? 0xff9911 : 0xc084fc);
            sparks.rate = pc.isSodium ? 24 : 45;
            reactFlame.rate = pc.isSodium ? 16 : 60;
            smoke.rate = 14;

            reactLight.position
              .copy(pc.root.position)
              .add(new THREE.Vector3(0, 0.04, 0));
            reactLight.color.setHex(pc.isSodium ? 0xff9911 : 0xc084fc);
            reactLight.intensity =
              (pc.isSodium ? 0.9 : 1.6) * (0.8 + 0.4 * Math.random());

            if (pc.life >= pc.duration) {
              pc.state = "done";
              pc.root.visible = false;
              sparks.emit(35, pc.root.position);
              reactFlame.emit(20, pc.root.position);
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

        dropZone.visible = anyHeld;
        zoneMat.opacity = anyOver ? 0.52 : 0.25;
        waterMat.color
          .copy(new THREE.Color(0.62, 0.84, 1.0))
          .lerp(new THREE.Color(0.95, 0.22, 0.65), pinkness);
      },
      dispose() {
        labAudio.setHiss(0);
        sparks.dispose();
        reactFlame.dispose();
        smoke.dispose();
      },
    };
  }

  // ---- 4. სითხეების შერევა ----
  function buildMixingLiquids(expRoot) {
    board.setIntro(
      "სითხეების შერევა (ორივე ხელით მართვა)",
      "აიღეთ სინჯარები ორივე ხელით და დახარეთ გადასასხმელად.\n\n" +
        "სცადეთ:\n" +
        "  • ფენოლფთალეინი + NaOH (ჟოლოსფერი), შემდეგ HCl (ნეიტრალიზაცია)\n" +
        "  • Pb(NO3)2 + KI („ოქროს წვიმა“ — ყვითელი ნალექი)\n" +
        "  • H2O2 + საპონი + KI (მინი ქაფი)",
    );

    const slotCount = 8;
    const spacing = 0.068;
    const rackZ = 0.02;
    const rackW = spacing * slotCount + 0.03;
    const rackMat = new THREE.MeshLambertMaterial({ color: 0x334155 });

    const base = new THREE.Mesh(
      new THREE.BoxGeometry(rackW, 0.012, 0.07),
      rackMat,
    );
    base.position.set(0, 0.006, rackZ);
    expRoot.add(base);

    const topBar = new THREE.Mesh(
      new THREE.BoxGeometry(rackW, 0.01, 0.05),
      rackMat,
    );
    topBar.position.set(0, 0.08, rackZ);
    expRoot.add(topBar);

    for (const sx of [-rackW * 0.48, rackW * 0.48]) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.01, 0.08, 0.05),
        rackMat,
      );
      post.position.set(sx, 0.04, rackZ);
      expRoot.add(post);
    }

    const REAGENTS = [
      ["სინჯარა 1", () => ChemicalMix.sodiumHydroxide(14)],
      ["სინჯარა 2", () => ChemicalMix.phenolphthalein(14)],
      ["სინჯარა 3", () => ChemicalMix.hydrochloricAcid(14)],
      ["სინჯარა 4", () => ChemicalMix.leadNitrate(14)],
      ["სინჯარა 5", () => ChemicalMix.potassiumIodide(14)],
      ["სინჯარა 6", () => ChemicalMix.peroxideWithSoap(11)],
      ["სინჯარა 7", () => ChemicalMix.empty()],
      ["სინჯარა 8", () => ChemicalMix.empty()],
    ];

    const containers = [];
    const tubeY = 0.014 + ContainerSpec.TestTube.length * 0.5;

    const GE_REACTIONS = {
      [Reaction.Neutralisation]: {
        title: "ნეიტრალიზაციის რეაქცია",
        eq: "HCl(aq) + NaOH(aq) → NaCl(aq) + H2O(l)",
        body: "მჟავას H+ და ტუტის OH- იონები წარმოქმნიან წყალს. ფენოლფთალეინი უფერულდება, როგორც კი ტუტე განეიტრალდება.",
      },
      [Reaction.IndicatorPink]: {
        title: "ინდიკატორის ფერის ცვლილება",
        eq: "HIn (უფერული) + OH- → In- (ჟოლოსფერი) + H2O",
        body: "ტუტე არეში (pH > 8.2) ფენოლფთალეინი იღებს მკვეთრ ჟოლოსფერ შეფერილობას.",
      },
      [Reaction.Precipitation]: {
        title: "დალექვა: ოქროს წვიმა (PbI2)",
        eq: "Pb(NO3)2(aq) + 2 KI(aq) → PbI2(s)↓ + 2 KNO3(aq)",
        body: "ტყვიის(II) და იოდიდის იონები წარმოქმნიან უხსნად ყვითელ ნალექს (PbI2), რომელიც თანდათან ილექება ფსკერზე.",
      },
      [Reaction.Decomposition]: {
        title: "კატალიზური დაშლა",
        eq: "2 H2O2(aq) → 2 H2O(l) + O2(g)   [კატალიზატორი: I-]",
        body: "იოდიდის იონები სწრაფად შლიან წყალბადის ზეჟანგს ჟანგბადად და წყლად, საპონი კი წარმოქმნის ქაფს.",
      },
    };

    REAGENTS.forEach(([label, makeFn], i) => {
      const x = (i - (slotCount - 1) * 0.5) * spacing;
      const tube = new LabContainer({
        spec: ContainerSpec.TestTube,
        label,
        mix: makeFn(),
        parent: expRoot,
        localPos: new THREE.Vector3(x, tubeY, rackZ),
        grabbable: true,
        onReaction: (r, t) => {
          const info = GE_REACTIONS[r] || ChemicalMix.info(r);
          board.show(`${info.title} (${t.label})`, info.eq, info.body);
        },
      });
      tube.returnHomeOnRelease = true;
      containers.push(tube);
    });

    return {
      containers,
      grabbables: containers,
      update(dt) {
        for (const c of containers) c.update(dt, containers, foamPool);
      },
      dispose() {
        for (const c of containers) c.dispose();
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
    board.showFooter("");

    buttons.forEach((btn, i) => {
      btn.userData.baseColor = i === index ? 0x10b981 : 0xe2e8f0;
      btn.material.color.setHex(btn.userData.baseColor);
    });

    const expRoot = new THREE.Group();
    desk.add(expRoot);

    let built;
    if (index === 0) built = buildToothpaste(expRoot);
    else if (index === 1) built = buildFlameTest(expRoot);
    else if (index === 2) built = buildAlkaliMetals(expRoot);
    else built = buildMixingLiquids(expRoot);

    activeExp = { root: expRoot, ...built };
  }

  // ---- Cross-Hand Point & Click + Simultaneous Two-Hand Grab ----------------
  const fingerRaycaster = new THREE.Raycaster();

  function updateHands() {
    const slots = [
      { side: "Left", slot: hands.left, mesh: handMeshL },
      { side: "Right", slot: hands.right, mesh: handMeshR },
    ];

    const items = activeExp ? activeExp.grabbables : [];
    for (const it of items) it.isHovered = false;

    const allConsoleBtns = [...buttons, ...extraButtons];
    for (const btn of allConsoleBtns) {
      btn.material.color.setHex(btn.userData.baseColor);
    }

    const pointedBtnByHand = { Left: null, Right: null };
    const poses = {};

    for (const { side, slot, mesh } of slots) {
      const pose = mesh.update(slot, vr.head);
      poses[side] = pose;

      if (!pose) {
        if (heldByHand[side]) {
          heldByHand[side].endHold();
          heldByHand[side] = null;
        }
        prevPinch[side] = false;
        continue;
      }

      const { pinchWorld, rayOrigin, rayDir } = pose;
      fingerRaycaster.set(rayOrigin, rayDir);
      const hits = fingerRaycaster.intersectObjects(allConsoleBtns, false);
      if (hits.length > 0 && hits[0].distance < 0.95) {
        pointedBtnByHand[side] = hits[0].object;
        mesh.pointerDot.visible = true;
        mesh.pointerDot.position.copy(hits[0].point);
        hits[0].object.material.color.setHex(0x38bdf8);
      } else {
        mesh.pointerDot.visible = false;
        for (const btn of allConsoleBtns) {
          if (
            pinchWorld.distanceTo(btn.getWorldPosition(new THREE.Vector3())) <
            0.095
          ) {
            pointedBtnByHand[side] = btn;
            btn.material.color.setHex(0x38bdf8);
            break;
          }
        }
      }
    }

    for (const { side, slot } of slots) {
      const pose = poses[side];
      if (!pose) continue;

      const { pinchWorld } = pose;
      const justPinched = slot.pinch && !prevPinch[side];
      const justReleased = !slot.pinch && prevPinch[side];
      prevPinch[side] = slot.pinch;

      if (justReleased && heldByHand[side]) {
        heldByHand[side].endHold();
        heldByHand[side] = null;
      }

      if (heldByHand[side]) {
        const target = heldByHand[side];
        const localTarget = desk.worldToLocal(pinchWorld.clone());
        localTarget.y = Math.max(0.03, localTarget.y);
        target.root.position.lerp(localTarget, 0.55);

        if (slot.points && slot.points.length >= 18) {
          const wrist = slot.points[0];
          const indexMcp = slot.points[5];
          const pinkyMcp = slot.points[17];

          const dx = Math.abs(pinkyMcp.x - indexMcp.x) + 0.035;
          const dy = pinkyMcp.y - indexMcp.y;
          const roll = THREE.MathUtils.clamp(
            Math.atan2(dy, dx) * 1.15,
            -1.6,
            1.6,
          );

          const verticalSpan = wrist.y - indexMcp.y;
          const forwardTilt = THREE.MathUtils.clamp(
            (0.2 - verticalSpan) * 4.5,
            -0.25,
            1.8,
          );

          const basePitch = target.holdStyle === "wand" ? -0.45 : 0;
          const targetQuat = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(basePitch - forwardTilt, 0, -roll, "YXZ"),
          );
          target.root.quaternion.slerp(targetQuat, 0.45);
        }
        continue;
      }

      if (justPinched) {
        const otherSide = side === "Left" ? "Right" : "Left";
        const targetBtn = pointedBtnByHand[otherSide] || pointedBtnByHand[side];
        if (targetBtn) {
          targetBtn.userData.onSelect?.();
          continue;
        }
      }

      let closest = null;
      let bestD = 0.17;
      for (const it of items) {
        if (it.isHeld) continue;
        const iWorld = it.root.getWorldPosition(new THREE.Vector3());
        let d = pinchWorld.distanceTo(iWorld);
        if (it.tip) {
          const midWorld = iWorld
            .clone()
            .lerp(it.tip.getWorldPosition(new THREE.Vector3()), 0.5);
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

  buildConsole();

  return {
    group,
    setMode() {},
    enter() {
      selectExperiment(0);
    },
    leave() {
      labAudio.stopAll();
      if (activeExp) {
        activeExp.dispose();
        desk.remove(activeExp.root);
        activeExp = null;
      }
      foamPool.clear();
    },
    update(time, dt) {
      updateHands();
      if (activeExp) {
        activeExp.update(dt, time);
        let inspected = null;
        for (const c of activeExp.containers) {
          if (c.isHeld) {
            inspected = c;
            break;
          }
        }
        if (!inspected) {
          for (const c of activeExp.containers) {
            if (c.isHovered) {
              inspected = c;
              break;
            }
          }
        }
        board.showFooter(
          inspected ? `${inspected.label}: ${inspected.mix.describe()}` : "",
        );
      }
      foamPool.update(dt);
    },
  };
}