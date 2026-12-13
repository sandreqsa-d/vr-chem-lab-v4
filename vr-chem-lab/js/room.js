// js/room.js — Balanced-Contrast Modern Daylight Science Laboratory
import * as THREE from '../vendor/three.module.min.js';

export function buildRoom(scene) {
  const room = new THREE.Group();
  room.visible = false;
  scene.add(room);

  // Balanced studio lab lighting (prevents white blowout while keeping the room bright)
  const hemi = new THREE.HemisphereLight(0xf8fafc, 0x64748b, 0.72);
  room.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xffffff, 0.78);
  keyLight.position.set(1.6, 3.2, 1.8);
  room.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.35);
  rimLight.position.set(-2.0, 2.2, -1.2);
  room.add(rimLight);

  // Medium slate-grey tiled laboratory floor
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 9),
    new THREE.MeshLambertMaterial({ color: 0x64748b })
  );
  floor.rotation.x = -Math.PI / 2;
  room.add(floor);

  const grid = new THREE.GridHelper(9, 18, 0x334155, 0x475569);
  grid.position.y = 0.002;
  room.add(grid);

  // Cool architectural slate-blue walls for crisp contrast against white/glass lab gear
  const backWallMat = new THREE.MeshLambertMaterial({ color: 0xb8c7d9, side: THREE.DoubleSide });
  const sideWallMat = new THREE.MeshLambertMaterial({ color: 0xc5d3e3, side: THREE.DoubleSide });

  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.6), backWallMat);
  backWall.position.set(0, 1.8, -2.35);
  room.add(backWall);

  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.6), sideWallMat);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-3.3, 1.8, 0);
  room.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.6), sideWallMat);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.position.set(3.3, 1.8, 0);
  room.add(rightWall);

  // Dark baseboards along walls for depth separation
  const trimMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
  const backTrim = new THREE.Mesh(new THREE.BoxGeometry(9, 0.12, 0.04), trimMat);
  backTrim.position.set(0, 0.06, -2.33);
  room.add(backTrim);

  // Ceiling with distinct dark-framed LED light panels
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 9),
    new THREE.MeshLambertMaterial({ color: 0x94a3b8, side: THREE.DoubleSide })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 3.1;
  room.add(ceiling);

  const panelFrameMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
  const panelGlowMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  for (const px of [-1.4, 0, 1.4]) {
    for (const pz of [-1.4, -0.3, 0.8]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.03, 0.72), panelFrameMat);
      frame.position.set(px, 3.08, pz);
      room.add(frame);

      const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.62), panelGlowMat);
      panel.rotation.x = Math.PI / 2;
      panel.position.set(px, 3.06, pz);
      room.add(panel);
    }
  }

  // Upper Frosted-Glass Wall Cabinets with Dark Slate Frames
  const cabBodyMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
  const cabGlassMat = new THREE.MeshPhongMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.48,
    shininess: 80,
  });

  for (let i = -2; i <= 2; i++) {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.66, 0.28), cabBodyMat);
    cab.position.set(i * 0.92, 2.15, -2.18);
    room.add(cab);

    const door = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.58, 0.02), cabGlassMat);
    door.position.set(i * 0.92, 2.15, -2.03);
    room.add(door);
  }

  for (const side of [-1, 1]) {
    for (let z = -1.5; z <= 0.6; z += 1.0) {
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.68, 0.92), cabBodyMat);
      upper.position.set(side * 3.12, 2.15, z);
      room.add(upper);

      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.60, 0.84), cabGlassMat);
      glass.position.set(side * 2.95, 2.15, z);
      room.add(glass);

      const lower = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.82, 0.96), new THREE.MeshLambertMaterial({ color: 0x64748b }));
      lower.position.set(side * 3.0, 0.41, z);
      room.add(lower);
    }
  }

  // Fume Hood & Exhaust Duct on Back-Right
  const hoodBase = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.85, 0.65), cabBodyMat);
  hoodBase.position.set(2.15, 0.425, -1.95);
  room.add(hoodBase);

  const hoodGlass = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.85, 0.60), cabGlassMat);
  hoodGlass.position.set(2.15, 1.28, -1.95);
  room.add(hoodGlass);

  const hoodTop = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.35, 0.66), trimMat);
  hoodTop.position.set(2.15, 1.88, -1.95);
  room.add(hoodTop);

  const duct = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.1, 14), trimMat);
  duct.position.set(2.15, 2.55, -1.95);
  room.add(duct);

  return room;
}