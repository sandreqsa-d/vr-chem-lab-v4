// js/room.js — Dark Atmospheric Chemistry Laboratory Environment
import * as THREE from '../vendor/three.module.min.js';

function makePeriodicTableTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, 1024, 512);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 1008, 496);

  ctx.fillStyle = '#38bdf8';
  ctx.font = '700 28px system-ui, sans-serif';
  ctx.fillText('პერიოდული სისტემა • PERIODIC TABLE OF ELEMENTS', 36, 48);

  const cols = 18;
  const rows = 7;
  const cw = 48;
  const ch = 48;
  const startX = 48;
  const startY = 82;
  const palette = ['#0284c7', '#0d9488', '#7c3aed', '#d97706', '#e11d48', '#2563eb'];

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      if (r === 0 && col > 0 && col < 17) continue;
      if ((r === 1 || r === 2) && col > 1 && col < 12) continue;
      const x = startX + col * (cw + 4);
      const y = startY + r * (ch + 4);
      ctx.fillStyle = palette[(r + col) % palette.length];
      ctx.globalAlpha = 0.35;
      ctx.fillRect(x, y, cw, ch);
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildRoom(scene) {
  const room = new THREE.Group();
  room.visible = false;
  scene.add(room);

  // Dark ambient + focused overhead lab spotlights
  const hemi = new THREE.HemisphereLight(0x94a3b8, 0x0f172a, 0.55);
  room.add(hemi);

  const benchSpot = new THREE.PointLight(0xf8fafc, 2.4, 4.5, 1.3);
  benchSpot.position.set(0, 2.25, -0.45);
  room.add(benchSpot);

  const cyanRimLight = new THREE.PointLight(0x38bdf8, 0.9, 5.0);
  cyanRimLight.position.set(-1.8, 1.9, -1.6);
  room.add(cyanRimLight);

  const emeraldRimLight = new THREE.PointLight(0x10b981, 0.75, 5.0);
  emeraldRimLight.position.set(1.8, 1.9, -1.6);
  room.add(emeraldRimLight);

  // Dark tiled laboratory floor
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 9),
    new THREE.MeshStandardMaterial({ color: 0x0b101b, roughness: 0.55, metalness: 0.15 })
  );
  floor.rotation.x = -Math.PI / 2;
  room.add(floor);

  // Subtle floor grid
  const grid = new THREE.GridHelper(9, 18, 0x1e293b, 0x111827);
  grid.position.y = 0.002;
  room.add(grid);

  // Dark slate laboratory walls
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85, side: THREE.DoubleSide });
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.8), wallMat);
  backWall.position.set(0, 1.9, -2.3);
  room.add(backWall);

  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.8), wallMat);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-3.4, 1.9, 0);
  room.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.8), wallMat);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.position.set(3.4, 1.9, 0);
  room.add(rightWall);

  // Dark ceiling with overhead suspended lamp fixture
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 9),
    new THREE.MeshStandardMaterial({ color: 0x070b14, roughness: 0.9, side: THREE.DoubleSide })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 3.2;
  room.add(ceiling);

  // Suspended Lab Task Lamp over the workbench
  const lampHousing = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.04, 0.18),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.7 })
  );
  lampHousing.position.set(0, 2.32, -0.48);
  room.add(lampHousing);

  const lampTube = new THREE.Mesh(
    new THREE.BoxGeometry(1.02, 0.015, 0.10),
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe })
  );
  lampTube.position.set(0, 2.295, -0.48);
  room.add(lampTube);

  for (const rx of [-0.42, 0.42]) {
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.9, 8),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8 })
    );
    rod.position.set(rx, 2.77, -0.48);
    room.add(rod);
  }

  // Periodic Table Poster on Back Wall
  const poster = new THREE.Mesh(
    new THREE.PlaneGeometry(1.65, 0.82),
    new THREE.MeshBasicMaterial({ map: makePeriodicTableTexture() })
  );
  poster.position.set(0, 1.85, -2.28);
  room.add(poster);

  // Background Chemical Storage Shelves with Glowing Reagent Bottles
  const shelfMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.5 });
  const bottleColors = [0x38bdf8, 0x10b981, 0xf59e0b, 0xf43f5e, 0xa855f7];

  for (const sx of [-1.75, 1.75]) {
    for (const sy of [1.15, 1.55, 1.95]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.025, 0.28), shelfMat);
      shelf.position.set(sx, sy, -2.14);
      room.add(shelf);

      for (let b = 0; b < 4; b++) {
        const col = bottleColors[(b + Math.round(sy * 10)) % bottleColors.length];
        const bottle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.032, 0.035, 0.13, 14),
          new THREE.MeshPhysicalMaterial({
            color: col,
            emissive: col,
            emissiveIntensity: 0.25,
            transparent: true,
            opacity: 0.72,
            roughness: 0.15,
          })
        );
        bottle.position.set(sx - 0.36 + b * 0.24, sy + 0.078, -2.12);
        room.add(bottle);
      }
    }
  }

  return room;
}