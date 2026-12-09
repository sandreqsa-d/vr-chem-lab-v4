// Module 2: Real-World Bridge display.
import * as THREE from '../vendor/three.module.min.js';
import { panel, button, place, mesh } from './ui.js';

const TOPICS = [
  { tab: 'Antacids', title: 'Calming your stomach',
    body: 'Stomach acid is hydrochloric acid. An antacid is a mild base that neutralizes the extra:\nMg(OH)₂ + 2HCl → MgCl₂ + 2H₂O' },
  { tab: 'Water & Soil', title: 'Healthy water and crops',
    body: 'Farmers spread lime (a base) on acidic soil so crops can take up nutrients.\nWater plants adjust pH, often to about 6.5–8.5, to protect pipes.' },
  { tab: 'Cooking', title: 'Chemistry in your kitchen',
    body: 'Baking soda (base) + vinegar or yogurt (acid) makes CO₂ bubbles that lift pancakes and cakes.\nLemon juice tames fishy-smelling bases.' }
];

function models() {
  const G = () => new THREE.Group();
  const stomach = G(), soil = G(), cook = G();
  const bag = mesh(new THREE.IcosahedronGeometry(0.2, 1), '#ff8fa3'); bag.scale.set(1, 1.25, 0.8);
  const pipe = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.18, 6), '#ff8fa3', -0.05, 0.28, 0);
  const pill = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 10), '#ffffff', 0.27, 0.12, 0.1); pill.rotation.x = 1.2;
  stomach.add(bag, pipe, pill);
  soil.add(mesh(new THREE.CylinderGeometry(0.2, 0.14, 0.24, 8), '#b5623c', 0, -0.16, 0),
    mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.03, 8), '#4a3020', 0, -0.03, 0),
    mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.3, 5), '#2f9e44', 0, 0.12, 0),
    mesh(new THREE.IcosahedronGeometry(0.11, 0), '#51cf66', 0, 0.3, 0));
  cook.add(mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.12, 10), '#8d99ae', 0, -0.1, 0),
    mesh(new THREE.BoxGeometry(0.26, 0.04, 0.06), '#333a4d', 0.34, -0.07, 0),
    mesh(new THREE.IcosahedronGeometry(0.1, 1), '#ffe03d', -0.05, 0.12, 0),
    mesh(new THREE.IcosahedronGeometry(0.04, 0), '#ffffff', 0.12, 0.05, 0));
  return [stomach, soil, cook];
}

export function createWorld() {
  const group = new THREE.Group();
  const info = panel(1.8, 0.9, '#9fe8ff'); place(info, 0, 2.04, -1.9, group);
  const props = models(), tabs = [];
  props.forEach(p => { p.position.set(0, 0.98, -1.9); group.add(p); });
  TOPICS.forEach((t, i) => {
    const b = button(`topic${i}`, t.tab, 0.52, 0.18, () => select(i), '#ffffff');
    place(b, (i - 1) * 0.55, 1.42, -1.85, group); tabs.push(b);
  });
  function select(i) {
    info.userData.set(TOPICS[i].title, TOPICS[i].body);
    tabs.forEach((b, k) => b.userData.setLabel(TOPICS[k].tab, k === i ? '#9fe8ff' : '#ffffff'));
    props.forEach((p, k) => p.visible = k === i);
  }
  select(0);
  return { group, enter() {}, update(t) { props.forEach(p => p.rotation.y = Math.sin(t * 0.6) * 0.7); }, reset() { select(0); } };
}
