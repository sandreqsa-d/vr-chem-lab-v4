import * as THREE from '../vendor/three.module.min.js';

const PX = 420; // canvas pixels per metre
export const EYE = new THREE.Vector3(0, 1.6, 0);

function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function wrap(g, text, max) {
  const out = []; let line = '';
  for (const word of text.split(' ')) {
    const next = line ? line + ' ' + word : word;
    if (g.measureText(next).width > max && line) { out.push(line); line = word; } else line = next;
  }
  out.push(line); return out;
}

export function canvasMesh(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.round(w * PX); c.height = Math.round(h * PX);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  mesh.userData = { canvas: c, g: c.getContext('2d'), tex };
  return mesh;
}

export function place(obj, x, y, z, parent) {
  obj.position.set(x, y, z); parent.add(obj); obj.lookAt(EYE); return obj;
}

/** Text panel. Font shrinks until everything fits, so nothing is ever clipped. */
export function panel(w, h, accent = '#ffd23f') {
  const mesh = canvasMesh(w, h);
  mesh.userData.set = (title, body = '') => {
    if (mesh.userData.text === `${title} ${body}`) return;   // avoid needless texture uploads
    const { canvas: c, g, tex } = mesh.userData;
    g.clearRect(0, 0, c.width, c.height);
    roundRect(g, 4, 4, c.width - 8, c.height - 8, 26);
    g.fillStyle = '#080d1c'; g.fill(); g.lineWidth = 7; g.strokeStyle = accent; g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'top';
    let size = 40, tl, bl, ts, total;
    do {
      ts = Math.round(size * 1.3);
      g.font = `800 ${ts}px system-ui,sans-serif`; tl = title ? wrap(g, title, c.width - 60) : [];
      g.font = `600 ${size}px system-ui,sans-serif`;
      bl = body ? body.split('\n').flatMap(p => wrap(g, p, c.width - 60)) : [];
      total = tl.length * ts * 1.15 + bl.length * size * 1.25 + (tl.length && bl.length ? 12 : 0);
    } while (total > c.height - 36 && --size > 18);
    let y = (c.height - total) / 2;
    g.fillStyle = accent; g.font = `800 ${ts}px system-ui,sans-serif`;
    for (const l of tl) { g.fillText(l, c.width / 2, y); y += ts * 1.15; }
    if (tl.length && bl.length) y += 12;
    g.fillStyle = '#ffffff'; g.font = `600 ${size}px system-ui,sans-serif`;
    for (const l of bl) { g.fillText(l, c.width / 2, y); y += size * 1.25; }
    tex.needsUpdate = true; mesh.userData.text = `${title} ${body}`;
  };
  return mesh;
}

/** Gaze / pinch selectable button. */
export function button(id, label, w, h, onSelect, bg = '#ffd23f', fg = '#10131c') {
  const mesh = canvasMesh(w, h);
  mesh.userData.setLabel = (text, back = bg, front = fg) => {
    const key = text + back + front;
    if (mesh.userData.drawn === key) return;
    mesh.userData.drawn = key;
    const { canvas: c, g, tex } = mesh.userData;
    g.clearRect(0, 0, c.width, c.height);
    roundRect(g, 3, 3, c.width - 6, c.height - 6, 22); g.fillStyle = back; g.fill();
    g.lineWidth = 5; g.strokeStyle = '#ffffff'; g.stroke();
    g.fillStyle = front; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = Math.min(48, c.height * 0.62);
    do { g.font = `800 ${size}px system-ui,sans-serif`; } while (g.measureText(text).width > c.width - 24 && --size > 14);
    g.fillText(text, c.width / 2, c.height / 2 + 2); tex.needsUpdate = true;
  };
  mesh.userData.setLabel(label);
  Object.assign(mesh.userData, { id, onSelect });
  return mesh;
}

export const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
export const mesh = (geo, color, x = 0, y = 0, z = 0, extra) => {
  const m = new THREE.Mesh(geo, lambert(color, extra)); m.position.set(x, y, z); return m;
};
