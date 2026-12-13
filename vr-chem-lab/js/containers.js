// js/containers.js — Crash-Free, High-FPS Borosilicate Containers, Tilted Meniscus & Cached Foam Pool
import * as THREE from '../vendor/three.module.min.js';
import { ChemicalMix } from './chemicalMix.js';

export const ContainerSpec = {
  TestTube: { name: 'Test tube', radius: 0.011, length: 0.135, roundBottom: true, wall: 0.0012, marks: 0 },
  Beaker: { name: 'Beaker', radius: 0.032, length: 0.088, roundBottom: false, wall: 0.0018, marks: 3 },
  Cylinder: { name: 'Graduated cylinder', radius: 0.034, length: 0.22, roundBottom: false, wall: 0.0022, marks: 9 },
};

function makeLabelTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 64);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.beginPath();
  ctx.roundRect(12, 8, 232, 48, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 33);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildOpenGlassGeometry(spec) {
  const rIn = spec.radius;
  const rOut = spec.radius + spec.wall;
  const halfH = spec.length * 0.5;
  const pts = [];

  if (spec.roundBottom) {
    const hemiY = -halfH + rIn;
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * (Math.PI * 0.5);
      pts.push(new THREE.Vector2(Math.sin(a) * rIn, hemiY - Math.cos(a) * rIn));
    }
  } else {
    pts.push(new THREE.Vector2(0, -halfH));
    pts.push(new THREE.Vector2(rIn, -halfH));
  }

  pts.push(new THREE.Vector2(rIn, halfH));
  pts.push(new THREE.Vector2(rOut + 0.0014, halfH + 0.0018));
  pts.push(new THREE.Vector2(rOut, halfH));

  if (spec.roundBottom) {
    const hemiY = -halfH + rIn;
    for (let i = 6; i >= 0; i--) {
      const a = (i / 6) * (Math.PI * 0.5);
      pts.push(new THREE.Vector2(Math.sin(a) * rOut, hemiY - Math.cos(a) * rOut));
    }
  } else {
    pts.push(new THREE.Vector2(rOut, -halfH - spec.wall));
    pts.push(new THREE.Vector2(0, -halfH - spec.wall));
  }

  const geo = new THREE.LatheGeometry(pts, 20);
  geo.computeVertexNormals();
  return geo;
}

export class FoamSystem {
  constructor(parent) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.blobs = [];
    this.geo = new THREE.IcosahedronGeometry(1, 0);
    this._matCache = new Map();
  }

  _getMaterial(color) {
    const hex = color.getHex();
    let mat = this._matCache.get(hex);
    if (!mat) {
      mat = new THREE.MeshLambertMaterial({ color: hex });
      this._matCache.set(hex, mat);
    }
    return mat;
  }

  emit(pos, dir, speed, radius, color) {
    if (this.blobs.length >= 140) {
      const old = this.blobs.shift();
      this.group.remove(old.mesh);
    }
    const mesh = new THREE.Mesh(this.geo, this._getMaterial(color));
    mesh.position.copy(pos);
    mesh.scale.setScalar(radius * 0.55);
    this.group.add(mesh);

    const spread = 0.18;
    const vel = dir.clone().multiplyScalar(speed).add(new THREE.Vector3(
      (Math.random() - 0.5) * spread,
      Math.random() * 0.08,
      (Math.random() - 0.5) * spread
    ));
    this.blobs.push({
      mesh,
      vel,
      radius,
      grow: 0,
      resting: false,
      floorY: 0.808,
    });
  }

  update(dt) {
    for (let i = 0; i < this.blobs.length; i++) {
      const b = this.blobs[i];
      if (b.grow < 1) {
        b.grow = Math.min(1, b.grow + dt * 3.5);
        b.mesh.scale.setScalar(b.radius * (0.55 + 0.55 * b.grow));
      }
      if (b.resting) continue;
      b.vel.y -= 1.35 * dt;
      b.vel.multiplyScalar(Math.max(0, 1 - 1.6 * dt));
      b.mesh.position.addScaledVector(b.vel, dt);

      const rFromCenter = Math.hypot(b.mesh.position.x, b.mesh.position.z + 0.56);
      const moundBump = Math.max(0, 0.05 * (1 - rFromCenter / 0.24));
      const floor = b.floorY + b.radius * 0.72 + moundBump;
      if (b.mesh.position.y <= floor) {
        b.mesh.position.y = floor;
        b.resting = true;
      }
    }
  }

  clear() {
    for (const b of this.blobs) {
      this.group.remove(b.mesh);
    }
    this.blobs.length = 0;
  }

  dispose() {
    this.clear();
    this.geo.dispose();
    for (const mat of this._matCache.values()) mat.dispose();
    this._matCache.clear();
  }
}

export class LabContainer {
  constructor({ spec, label, mix, parent, localPos, grabbable = true, onReaction = null }) {
    this.spec = spec;
    this.label = label;
    this.mix = mix || ChemicalMix.empty();
    this.grabbable = grabbable;
    this.onReaction = onReaction;

    this.scale = spec.radius / 0.0075;
    this.capacityML = Math.PI * spec.radius * spec.radius * spec.length * 1e6;
    this.catchRadius = Math.max(0.055, spec.radius * 2.1);
    this.returnHomeOnRelease = false;
    this.foamPalette = null;
    this.stripeSeconds = 0.16;

    this.isHeld = false;
    this.isHovered = false;
    this.isPouring = false;
    this.heat = 0;

    this._incoming = null;
    this._foamAcc = 0;
    this._foamTime = 0;
    this._fill = 0;
    this._fillSegments = null;
    this._cooldown = {};
    this._lastLabel = '';
    this._labelTimer = 0;
    this._particles = [];

    this.homeLocalPos = localPos.clone();
    this.homeLocalQuat = new THREE.Quaternion();
    this._returning = false;
    this._returnT = 0;
    this._returnFromPos = new THREE.Vector3();
    this._returnFromQuat = new THREE.Quaternion();

    this.root = new THREE.Group();
    this.root.position.copy(localPos);
    parent.add(this.root);

    this._buildVisuals();
  }

  _buildVisuals() {
    const spec = this.spec;

    const glassGeo = buildOpenGlassGeometry(spec);
    this.glassMat = new THREE.MeshPhongMaterial({
      color: new THREE.Color(0.75, 0.90, 0.98),
      specular: new THREE.Color(1, 1, 1),
      shininess: 100,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.glassMesh = new THREE.Mesh(glassGeo, this.glassMat);
    this.glassMesh.renderOrder = 4;
    this.root.add(this.glassMesh);

    if (spec.marks > 0) {
      const markMat = new THREE.MeshBasicMaterial({ color: 0x334155 });
      for (let m = 1; m <= spec.marks; m++) {
        const y = -spec.length * 0.5 + (spec.length * 0.88 * m) / (spec.marks + 1);
        const major = m % 2 === 0;
        const mark = new THREE.Mesh(
          new THREE.BoxGeometry(major ? 0.013 : 0.007, 0.0009, 0.0005),
          markMat
        );
        mark.position.set(spec.radius * 0.42, y, -(spec.radius + spec.wall + 0.0004));
        this.root.add(mark);
      }
    }

    this.clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 10);
    const liqGeo = new THREE.CylinderGeometry(spec.radius * 0.95, spec.radius * 0.95, spec.length * 0.98, 20);
    this.liquidMat = new THREE.MeshLambertMaterial({
      color: new THREE.Color(0.55, 0.82, 0.98),
      transparent: true,
      opacity: 0.65,
      clippingPlanes: [this.clipPlane],
      side: THREE.DoubleSide,
    });
    this.liquidMesh = new THREE.Mesh(liqGeo, this.liquidMat);
    this.liquidMesh.renderOrder = 2;
    this.root.add(this.liquidMesh);

    const capGeo = new THREE.CircleGeometry(spec.radius * 0.95, 20);
    capGeo.rotateX(-Math.PI / 2);
    this.capMesh = new THREE.Mesh(capGeo, this.liquidMat);
    this.capMesh.renderOrder = 3;
    this.root.add(this.capMesh);

    this._labelTex = makeLabelTexture(this.mix.shortLabel || this.label);
    const labelW = Math.max(0.055, spec.radius * 2.2);
    const labelH = labelW * 0.26;
    const labelMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(labelW, labelH),
      new THREE.MeshBasicMaterial({ map: this._labelTex, transparent: true, depthWrite: false })
    );
    const labelY = spec.roundBottom ? -spec.length * 0.18 : -spec.length * 0.5 + Math.min(0.022, spec.length * 0.22);
    labelMesh.position.set(0, labelY, -(spec.radius + spec.wall + 0.0015));
    labelMesh.rotation.y = Math.PI;
    this.root.add(labelMesh);

    const streamGeo = new THREE.CylinderGeometry(0.0022, 0.0016, 1, 6);
    this.streamMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
    });
    this.streamMesh = new THREE.Mesh(streamGeo, this.streamMat);
    this.streamMesh.visible = false;
    this.root.parent.add(this.streamMesh);
  }

  getMouthWorld(out = new THREE.Vector3()) {
    this.root.updateMatrixWorld();
    return out.set(0, this.spec.length * 0.5, 0).applyMatrix4(this.root.matrixWorld);
  }

  getLowestRimWorld(out = new THREE.Vector3()) {
    this.root.updateMatrixWorld();
    const r = this.spec.radius;
    const y = this.spec.length * 0.5;
    let lowestY = Infinity;
    const tmp = new THREE.Vector3();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      tmp.set(Math.cos(a) * r, y, Math.sin(a) * r).applyMatrix4(this.root.matrixWorld);
      if (tmp.y < lowestY) {
        lowestY = tmp.y;
        out.copy(tmp);
      }
    }
    return out;
  }

  isOver(target) {
    if (!target) return false;
    const from = this.getMouthWorld(new THREE.Vector3());
    const mouth = target.getMouthWorld(new THREE.Vector3());
    const drop = from.y - mouth.y;
    const horiz = Math.hypot(from.x - mouth.x, from.z - mouth.z);
    return drop > 0.003 && drop < 0.8 && horiz < target.catchRadius;
  }

  receive(liquid) {
    if (!this._incoming) this._incoming = liquid;
    else this._incoming.add(liquid);
  }

  beginHold() {
    this.isHeld = true;
    this._returning = false;
  }

  endHold() {
    this.isHeld = false;
    if (this.returnHomeOnRelease) {
      this._returning = true;
      this._returnT = 0;
      this._returnFromPos.copy(this.root.position);
      this._returnFromQuat.copy(this.root.quaternion);
    }
  }

  update(dt, allContainers, foamPool) {
    if (this._incoming) {
      this.mix.add(this._incoming);
      this._incoming = null;
    }

    const happened = this.mix.step(dt);
    for (const key of Object.keys(this._cooldown)) {
      this._cooldown[key] = Math.max(0, this._cooldown[key] - dt);
    }
    for (const r of happened) {
      if (!this._cooldown[r] || this._cooldown[r] <= 0) {
        this._cooldown[r] = 4.0;
        this.onReaction?.(r, this);
      }
    }

    this.heat = THREE.MathUtils.clamp(this.heat * Math.exp(-dt / 20) + (this.mix.O2Rate * dt) / 250, 0, 1);

    if (this._returning && !this.isHeld) {
      this._returnT += dt;
      const t = Math.min(1, this._returnT / 0.4);
      const s = t * t * (3 - 2 * t);
      this.root.position.lerpVectors(this._returnFromPos, this.homeLocalPos, s);
      this.root.quaternion.slerpQuaternions(this._returnFromQuat, this.homeLocalQuat, s);
      if (t >= 1) this._returning = false;
    }

    if (this.isHeld) {
      this.glassMat.color.setRGB(0.15, 0.85, 0.50);
      this.glassMat.opacity = 0.48;
    } else if (this.isHovered) {
      this.glassMat.color.setRGB(0.95, 0.78, 0.15);
      this.glassMat.opacity = 0.42;
    } else {
      this.glassMat.color.setRGB(0.75, 0.90, 0.98);
      this.glassMat.opacity = 0.34;
    }

    this._updateLiquidVisual();
    this._updatePour(dt, allContainers);
    this._updateParticles(dt);
    this._updateFoam(dt, foamPool);
    if (this.foamPalette) this._updateFoamFill(dt);

    this._labelTimer -= dt;
    if (this._labelTimer <= 0) {
      this._labelTimer = 0.4;
      const lbl = this.mix.shortLabel;
      if (lbl !== this._lastLabel) {
        this._lastLabel = lbl;
        this._refreshLabel(lbl);
      }
    }
  }

  _updateLiquidVisual() {
    const hasLiq = !this.mix.isEmpty;
    this.liquidMesh.visible = hasLiq;
    this.capMesh.visible = hasLiq;
    if (!hasLiq) return;

    const vis = this.mix.getLiquidVisual();
    this.liquidMat.color.copy(vis.color);
    this.liquidMat.opacity = Math.max(0.55, vis.opacity);
    this.streamMat.color.copy(vis.color);

    const fillFrac = THREE.MathUtils.clamp(this.mix.VolumeML / this.capacityML, 0.02, 0.98);
    const localSurfaceY = -this.spec.length * 0.5 + this.spec.length * fillFrac;

    this.root.updateMatrixWorld();
    const worldCenter = new THREE.Vector3(0, localSurfaceY, 0).applyMatrix4(this.root.matrixWorld);
    this.clipPlane.constant = worldCenter.y;

    this.capMesh.position.set(0, localSurfaceY, 0);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.root.getWorldQuaternion(new THREE.Quaternion()));
    const tilt = Math.acos(THREE.MathUtils.clamp(up.y, -1, 1));
    this.capMesh.scale.set(1, 1, 1 / Math.max(0.35, Math.cos(tilt)));
  }

  _updatePour(dt, allContainers) {
    this.isPouring = false;
    if (this.mix.isEmpty) {
      this.streamMesh.visible = false;
      return;
    }

    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.root.getWorldQuaternion(new THREE.Quaternion()));
    const fillFrac = THREE.MathUtils.clamp(this.mix.VolumeML / this.capacityML, 0.02, 0.98);
    const pourAngle = Math.PI * (0.48 - 0.26 * fillFrac);
    const tilt = Math.acos(THREE.MathUtils.clamp(up.y, -1, 1));

    if (tilt < pourAngle) {
      this.streamMesh.visible = false;
      return;
    }

    this.isPouring = true;
    const widthFactor = this.scale * this.scale;
    const rate = Math.min(6.0 * widthFactor, (tilt - pourAngle + 0.15) * 18.0 * widthFactor);
    const poured = this.mix.take(Math.min(rate * dt, this.mix.VolumeML));

    const rim = this.getLowestRimWorld(new THREE.Vector3());
    let receiver = null;
    let bestScore = 1.0;

    for (const other of allContainers) {
      if (other === this) continue;
      const otherUp = new THREE.Vector3(0, 1, 0).applyQuaternion(other.root.getWorldQuaternion(new THREE.Quaternion()));
      if (otherUp.y < 0.5) continue;
      const mouth = other.getMouthWorld(new THREE.Vector3());
      const drop = rim.y - mouth.y;
      if (drop < 0.003 || drop > 0.8) continue;
      const horiz = Math.hypot(rim.x - mouth.x, rim.z - mouth.z);
      const score = horiz / Math.max(other.catchRadius, 0.001);
      if (score < bestScore) {
        bestScore = score;
        receiver = other;
      }
    }

    const end = receiver
      ? receiver.getMouthWorld(new THREE.Vector3()).add(new THREE.Vector3(0, -0.01, 0))
      : new THREE.Vector3(rim.x, 0.805, rim.z);

    if (receiver) receiver.receive(poured);

    const dir = new THREE.Vector3().subVectors(end, rim);
    const len = dir.length();
    if (len > 0.002) {
      this.streamMesh.position.addVectors(rim, end).multiplyScalar(0.5);
      this.streamMesh.scale.set(1 + 0.2 * Math.sqrt(rate), len, 1 + 0.2 * Math.sqrt(rate));
      this.streamMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      this.streamMesh.visible = true;
    } else {
      this.streamMesh.visible = false;
    }
  }

  _updateParticles(dt) {
    const wanted = THREE.MathUtils.clamp(Math.round((this.mix.totalPbI2 / 0.5) * 35), 0, 35);
    while (this._particles.length < wanted && !this.mix.isEmpty) {
      const grain = new THREE.Mesh(
        new THREE.SphereGeometry(0.0014, 5, 5),
        new THREE.MeshBasicMaterial({ color: Math.random() < 0.3 ? 0xfde047 : 0xeab308 })
      );
      const r = this.spec.radius * 0.75 * Math.sqrt(Math.random());
      const a = Math.random() * Math.PI * 2;
      grain.position.set(Math.cos(a) * r, -this.spec.length * 0.1 + Math.random() * this.spec.length * 0.3, Math.sin(a) * r);
      this.root.add(grain);
      this._particles.push({ mesh: grain, speed: 0.004 + Math.random() * 0.006 });
    }
    while (this._particles.length > wanted) {
      const p = this._particles.pop();
      this.root.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
    }
    const floor = -this.spec.length * 0.46;
    for (const p of this._particles) {
      if (p.mesh.position.y > floor) {
        p.mesh.position.y = Math.max(floor, p.mesh.position.y - p.speed * dt);
      }
    }
  }

  _updateFoam(dt, foamPool) {
    if (!foamPool) return;
    const rate = this.mix.foamRate;
    if (rate < 1.0) {
      this._foamAcc = 0;
      return;
    }
    const blobRadius = THREE.MathUtils.clamp(this.spec.radius * 0.9, 0.012, 0.036);
    const blobVol = (4 / 3) * Math.PI * blobRadius * blobRadius * blobRadius * 1e6;
    const area = Math.PI * this.spec.radius * this.spec.radius;
    const maxSpeed = 0.55 + 0.75 * THREE.MathUtils.clamp((this.spec.radius - 0.0075) / 0.02, 0, 1);
    const speed = THREE.MathUtils.clamp((rate * 1e-6) / area, 0.18, maxSpeed);

    this._foamTime += dt;
    this._foamAcc += rate * dt;
    const mouth = this.getMouthWorld(new THREE.Vector3());
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.root.getWorldQuaternion(new THREE.Quaternion()));

    let emitted = 0;
    while (this._foamAcc >= blobVol && emitted < 8) {
      this._foamAcc -= blobVol;
      emitted++;
      const a = Math.random() * Math.PI * 2;
      const r = this.spec.radius * 0.4 * Math.random();
      const pos = mouth.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
      foamPool.emit(pos, up, speed, blobRadius, this._foamColor());
    }
  }

  _foamColor() {
    const shade = 0.9 + 0.1 * Math.random();
    if (!this.foamPalette || this.foamPalette.length === 0) {
      return new THREE.Color(0.98 * shade, 0.9 * shade, 0.72 * shade);
    }
    const idx = Math.floor(this._foamTime / Math.max(0.02, this.stripeSeconds)) % this.foamPalette.length;
    const c = this.foamPalette[idx];
    return new THREE.Color(c.r * shade, c.g * shade, c.b * shade);
  }

  _updateFoamFill(dt) {
    if (this.mix.foamRate > 20) {
      this._fill = Math.min(1, this._fill + dt / 0.5);
    }
    const show = this._fill > 0.001;
    if (show && !this._fillSegments) {
      this._fillSegments = this.foamPalette.map((c) => {
        const seg = new THREE.Mesh(
          new THREE.CylinderGeometry(this.spec.radius * 0.94, this.spec.radius * 0.94, 1, 16),
          new THREE.MeshLambertMaterial({ color: c })
        );
        this.root.add(seg);
        return seg;
      });
    }
    if (!this._fillSegments) return;

    const top = this.spec.length * 0.5;
    const fillFrac = THREE.MathUtils.clamp(this.mix.VolumeML / this.capacityML, 0.02, 0.98);
    const bottom = -this.spec.length * 0.5 + this.spec.length * fillFrac;
    const height = Math.max(0, (top - bottom) * this._fill);
    const each = height / this._fillSegments.length;

    for (let i = 0; i < this._fillSegments.length; i++) {
      const seg = this._fillSegments[i];
      seg.visible = show && each > 0.0005;
      if (!seg.visible) continue;
      seg.position.set(0, bottom + each * (i + 0.5), 0);
      seg.scale.set(1, each, 1);
    }
  }

  _refreshLabel(text) {
    const canvas = this._labelTex.image;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.beginPath();
    ctx.roundRect(12, 8, 232, 48, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 33);
    this._labelTex.needsUpdate = true;
  }

  dispose() {
    this.root.parent?.remove(this.root);
    this.streamMesh?.parent?.remove(this.streamMesh);
    this._labelTex?.dispose();
  }
}