// Lightweight lab glassware: smooth lathe shapes and printed labels, no image files.
import * as THREE from '../vendor/three.module.min.js';

const SEG = 24;
const solid = (color, extra = {}) => new THREE.MeshPhongMaterial({ color, shininess: 70, specular: '#333333', ...extra });
const lathe = pts => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), SEG);

function printed(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
/** A curved sticker wrapped around the front of a cylinder. */
function wrapLabel(radius, height, arc, texture, extra = {}) {
  return new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, SEG, 1, true, -arc / 2, arc),
    new THREE.MeshBasicMaterial({ map: texture, ...extra }));
}

/** Reagent bottle, centred on its origin (bottom at -0.11). */
export function bottleModel(color, formula, word) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(lathe([[0, -0.11], [0.082, -0.11], [0.092, -0.095], [0.092, 0.07], [0.082, 0.1],
    [0.042, 0.128], [0.036, 0.165], [0, 0.165]]), solid(color)));
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.038, SEG), solid('#f4f6fb'));
  cap.position.y = 0.182; g.add(cap);
  const label = wrapLabel(0.0935, 0.125, 2.2, printed(512, 256, (c, w, h) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    c.fillStyle = color; c.fillRect(0, 0, w, 26); c.fillRect(0, h - 26, w, 26);
    c.fillStyle = '#10131c'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '900 108px system-ui,sans-serif'; c.fillText(formula, w / 2, 104);
    c.font = '800 54px system-ui,sans-serif'; c.fillText(word, w / 2, 190);
  }));
  label.position.y = -0.015; g.add(label);
  return g;
}

/** Graduated beaker standing on its origin. Returns the group and its liquid. */
export function beakerModel(height, radius, capacity) {
  const g = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, SEG, 1, true),
    new THREE.MeshPhongMaterial({ color: '#dff3ff', transparent: true, opacity: 0.24, shininess: 120,
      specular: '#ffffff', side: THREE.DoubleSide, depthWrite: false }));
  wall.position.y = height / 2; wall.renderOrder = 3;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.008, 6, SEG * 2), solid('#ffffff'));
  rim.rotation.x = Math.PI / 2; rim.position.y = height;
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.012, SEG), solid('#cfe6f5', { transparent: true, opacity: 0.3, depthWrite: false }));
  floor.position.y = 0.006;
  const marks = wrapLabel(radius + 0.002, height, 1.5, printed(256, 384, (c, w, h) => {
    c.strokeStyle = '#ffffff'; c.fillStyle = '#ffffff'; c.lineWidth = 6; c.font = '800 34px system-ui,sans-serif';
    for (let ml = 20; ml <= 100; ml += 20) {
      const y = h * (1 - ml / capacity);
      c.beginPath(); c.moveTo(40, y); c.lineTo(110, y); c.stroke(); c.fillText(`${ml}`, 124, y + 12);
    }
    c.fillText('mL', 124, 40);
  }), { transparent: true, depthWrite: false });
  marks.position.y = height / 2; marks.renderOrder = 4;
  const liquid = new THREE.Mesh(new THREE.CylinderGeometry(radius - 0.01, radius - 0.01, 1, SEG), solid('#c4001a'));
  g.add(floor, liquid, wall, marks, rim);
  return { group: g, liquid };
}
