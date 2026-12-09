// Low-poly lab shell: no shadows, no textures, a few dozen draw calls.
import * as THREE from '../vendor/three.module.min.js';
import { mesh, panel, place } from './ui.js';

export function buildRoom(scene) {
  scene.background = new THREE.Color('#1a2440');
  scene.add(new THREE.HemisphereLight(0xffffff, 0x33405c, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.2); sun.position.set(2, 4, 1); scene.add(sun);
  const room = new THREE.Group(); scene.add(room);
  const box = (w, h, d, c, x, y, z) => room.add(mesh(new THREE.BoxGeometry(w, h, d), c, x, y, z));
  box(10, 0.1, 10, '#39435f', 0, -0.05, 0);
  box(10, 3.6, 0.1, '#26355c', 0, 1.8, -4.2);
  box(0.1, 3.6, 10, '#202d4f', -4.6, 1.8, 0);
  box(0.1, 3.6, 10, '#202d4f', 4.6, 1.8, 0);
  for (const x of [-3.1, 3.1]) {            // shelves with flasks
    for (const y of [1.1, 1.9]) {
      box(1.6, 0.06, 0.35, '#8a6a4a', x, y, -4);
      ['#ff6b6b', '#4dd4ac', '#74a9ff'].forEach((c, i) =>
        room.add(mesh(new THREE.ConeGeometry(0.14, 0.34, 7), c, x - 0.45 + i * 0.45, y + 0.2, -4)));
    }
  }
  const sign = panel(2.4, 0.34, '#9fe8ff'); sign.userData.set('CHEMISTRY LAB'); place(sign, 0, 3.05, -4.1, room);
  return room;
}
