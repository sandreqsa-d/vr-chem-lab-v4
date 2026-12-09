// Realistic enclosed 3D Analytical Chemistry Laboratory environment
// Features: ceramic tile walls with cobalt stripe, tiled floor, overhead LED fixtures,
// ventilated Fume Hood, wall chemical racks, side sink counter, window with sky, and central lab island.
import * as THREE from '../vendor/three.module.min.js';
import { panel, place } from './ui.js';

function makeGridTexture(bg, line, cells, stripeY = -1, stripeColor = '#1d63dc') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 512);
  g.strokeStyle = line;
  g.lineWidth = 2;
  const step = 512 / cells;
  for (let i = 0; i <= cells; i++) {
    const p = i * step;
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 512); g.stroke();
    g.beginPath(); g.moveTo(0, p); g.lineTo(512, p); g.stroke();
  }
  if (stripeY >= 0) {
    g.fillStyle = stripeColor;
    g.fillRect(0, stripeY, 512, 14);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function makeWindowTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 384;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 384);
  grad.addColorStop(0, '#60a5fa');
  grad.addColorStop(1, '#dbeafe');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 384);
  // Soft clouds
  g.fillStyle = 'rgba(255,255,255,0.88)';
  for (const [cx, cy, r] of [[135, 130, 42], [172, 138, 34], [350, 175, 38], [385, 182, 30]]) {
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
  }
  // Window frame mullions
  g.strokeStyle = '#e2e8f0';
  g.lineWidth = 14;
  g.strokeRect(7, 7, 498, 370);
  g.beginPath(); g.moveTo(256, 0); g.lineTo(256, 384); g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFumeHoodSign() {
  const c = document.createElement('canvas');
  c.width = 320; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#1d63dc';
  g.beginPath(); g.roundRect(4, 4, 312, 56, 12); g.fill();
  g.fillStyle = '#ffffff';
  g.font = '800 28px system-ui,sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('FUME HOOD', 160, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildRoom(scene) {
  scene.background = new THREE.Color('#cfd8e3');
  scene.fog = new THREE.Fog('#cfd8e3', 9, 20);

  // Studio + clinical overhead lighting
  const hemi = new THREE.HemisphereLight(0xffffff, 0x8b9bb0, 1.35);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
  keyLight.position.set(2.5, 4.5, 2.8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const fillLight = new THREE.PointLight(0xe0f2fe, 0.7, 10);
  fillLight.position.set(-2.2, 2.8, -0.5);
  scene.add(fillLight);

  const room = new THREE.Group();
  scene.add(room);

  // Floor (ceramic lab tiles)
  const floorTex = makeGridTexture('#cbd5e1', '#94a3b8', 8);
  floorTex.repeat.set(6, 6);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(11, 11),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.45, metalness: 0.05 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  room.add(floor);

  // Ceiling + 3 recessed LED light panels
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(11, 11),
    new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.85 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 3.55;
  room.add(ceiling);

  for (const lx of [-2.6, 0, 2.6]) {
    const panelLight = new THREE.Mesh(
      new THREE.BoxGeometry(1.35, 0.05, 0.75),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    panelLight.position.set(lx, 3.52, -1.6);
    room.add(panelLight);
  }

  // Walls: lower half tiled with cobalt blue trim, upper half clean off-white plaster
  const wallTileTex = makeGridTexture('#f1f5f9', '#cbd5e1', 12, 0, '#1d63dc');
  wallTileTex.repeat.set(5, 1);
  const lowerWallMat = new THREE.MeshStandardMaterial({ map: wallTileTex, roughness: 0.35 });
  const upperWallMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.75 });

  function addWall(w, x, z, rotY) {
    const g = new THREE.Group();
    const low = new THREE.Mesh(new THREE.BoxGeometry(w, 1.75, 0.12), lowerWallMat);
    low.position.y = 0.875;
    low.receiveShadow = true;
    const high = new THREE.Mesh(new THREE.BoxGeometry(w, 1.8, 0.12), upperWallMat);
    high.position.y = 2.65;
    g.add(low, high);
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    room.add(g);
  }
  addWall(11, 0, -4.4, 0);
  addWall(11, -4.8, 0, Math.PI / 2);
  addWall(11, 4.8, 0, -Math.PI / 2);
  addWall(11, 0, 4.8, Math.PI);

  // Back-left Fume Hood (matching reference screenshot)
  const hood = new THREE.Group();
  const hoodBody = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 2.65, 0.85),
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 })
  );
  hoodBody.position.y = 1.325;
  const hoodSash = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 1.05, 0.04),
    new THREE.MeshPhysicalMaterial({ color: '#bae6fd', transparent: true, opacity: 0.45, roughness: 0.1 })
  );
  hoodSash.position.set(0, 1.62, 0.43);
  const hoodCounter = new THREE.Mesh(
    new THREE.BoxGeometry(1.82, 0.07, 0.92),
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.3 })
  );
  hoodCounter.position.set(0, 1.02, 0.03);
  const hoodSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.13),
    new THREE.MeshBasicMaterial({ map: makeFumeHoodSign() })
  );
  hoodSign.position.set(0, 2.42, 0.44);
  hood.add(hoodBody, hoodSash, hoodCounter, hoodSign);
  hood.position.set(-2.35, 0, -3.9);
  room.add(hood);

  // Center-back double shelves with rows of colorful reagent vials
  const shelfMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.4, metalness: 0.3 });
  const vialColors = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16'];
  for (const sy of [2.05, 2.55]) {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.04, 0.24), shelfMat);
    shelf.position.set(-0.25, sy, -4.22);
    room.add(shelf);
    for (let i = 0; i < 14; i++) {
      const vx = -1.2 + i * 0.145;
      const vial = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.032, 0.19, 10),
        new THREE.MeshStandardMaterial({ color: vialColors[(i + (sy > 2.2 ? 3 : 0)) % vialColors.length], roughness: 0.25 })
      );
      vial.position.set(vx, sy + 0.115, -4.2);
      room.add(vial);
    }
  }

  // Back-right daylight window
  const win = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.35),
    new THREE.MeshBasicMaterial({ map: makeWindowTexture() })
  );
  win.position.set(2.15, 2.25, -4.32);
  room.add(win);

  // Left wall sink station & faucet
  const sideCounterMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.5 });
  const topMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.35 });
  const leftCabinet = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.92, 2.6), sideCounterMat);
  leftCabinet.position.set(-4.35, 0.46, -1.6);
  const leftTop = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 2.66), topMat);
  leftTop.position.set(-4.35, 0.95, -1.6);
  const sinkBasin = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.02, 0.85),
    new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.7, roughness: 0.25 })
  );
  sinkBasin.position.set(-4.3, 0.985, -1.5);
  const faucetNeck = new THREE.Mesh(
    new THREE.TorusGeometry(0.11, 0.016, 8, 16, Math.PI),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.85, roughness: 0.2 })
  );
  faucetNeck.position.set(-4.55, 1.18, -1.5);
  faucetNeck.rotation.y = Math.PI / 2;
  room.add(leftCabinet, leftTop, sinkBasin, faucetNeck);

  // Right wall lab counter
  const rightCabinet = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.92, 2.8), sideCounterMat);
  rightCabinet.position.set(4.35, 0.46, -1.4);
  const rightTop = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 2.86), topMat);
  rightTop.position.set(4.35, 0.95, -1.4);
  room.add(rightCabinet, rightTop);

  // Overhead lab header banner
  const sign = panel(2.2, 0.3, '#38bdf8');
  sign.userData.set('ANALYTICAL CHEMISTRY LAB');
  place(sign, 0, 3.18, -4.25, room);

  return room;
}