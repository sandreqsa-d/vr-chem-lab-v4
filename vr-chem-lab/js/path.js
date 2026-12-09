// Module 1: "Where to Start" roadmap + 2-question placement quiz.
import * as THREE from '../vendor/three.module.min.js';
import { panel, button, place, mesh } from './ui.js';

export const STEPS = [
  { name: 'Acids & Bases', color: '#ff7a59',
    lesson: 'Acids release H⁺ ions in water (lemon juice, vinegar). Bases release OH⁻ ions or accept H⁺ (soap, baking soda).' },
  { name: 'The pH Scale', color: '#4dd4ac',
    lesson: 'pH runs about 0–14. Below 7 is acidic, 7 is neutral, above 7 is basic (at 25 °C). One pH unit = 10× change in H⁺.' },
  { name: 'Neutralization', color: '#74a9ff',
    lesson: 'Acid + base → salt + water.\nHCl + NaOH → NaCl + H₂O\nThe core step: H⁺ + OH⁻ → H₂O' }
];
export const QUIZ = [
  { q: 'Which of these is an acid?', options: ['Lemon juice', 'Soapy water', 'Baking soda'], correct: 0 },
  { q: 'A solution has pH 3. It is…', options: ['Basic', 'Neutral', 'Acidic'], correct: 2 }
];
export const startingStep = right => !right[0] ? 0 : !right[1] ? 1 : 2;

export function createPath(go) {
  const group = new THREE.Group();
  const info = panel(1.85, 0.6), cards = [], answers = [];
  place(info, 0, 2.15, -1.9, group);
  let q = -1, right = [], recommended = null, open = 0;

  STEPS.forEach((s, i) => {
    const x = (i - 1) * 0.82;
    const card = button(`step${i}`, `${i + 1}. ${s.name}`, 0.76, 0.3, () => lesson(i), s.color);
    place(card, x, 1.27, -2.2, group); cards.push(card);
    group.add(mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.9, 8), s.color, x, 0.45, -2.45));
  });
  for (let i = 0; i < 6; i++) group.add(mesh(new THREE.BoxGeometry(0.28, 0.02, 0.14), '#ffd23f', -0.9 + i * 0.36, 0.02, -1.9));
  const marker = new THREE.Group();
  const arrow = mesh(new THREE.ConeGeometry(0.09, 0.14, 4), '#ffd23f'); arrow.rotation.x = Math.PI;
  const tag = button('startHere', 'START HERE', 0.6, 0.15); tag.position.y = -0.17;
  marker.add(arrow, tag); group.add(marker); marker.visible = false;

  const action = button('quizStart', 'Take 2-question quiz', 0.9, 0.17, startQuiz);
  place(action, 0, 1.8, -2.25, group);
  [0, 1, 2, 3].forEach(i => {
    const b = button(`answer${i}`, '', 0.43, 0.17, () => answer(i), '#ffffff');
    place(b, (i - 1.5) * 0.46, 1.745, -1.8, group); answers.push(b);
  });

  function show(mode) {
    answers.forEach(b => b.visible = mode === 'quiz');
    action.visible = mode !== 'quiz';
    marker.visible = recommended !== null && mode !== 'quiz';
    cards.forEach(c => c.visible = mode !== 'quiz');
  }
  function intro() {
    info.userData.set('Where should you start?', 'Answer 2 quick questions, or look at any step below.');
    action.userData.id = 'quizStart'; action.userData.setLabel('Take 2-question quiz'); action.userData.onSelect = startQuiz; show('intro');
  }
  function startQuiz() { q = 0; right = []; recommended = null; ask(); }
  function ask() {
    const item = QUIZ[q];
    info.userData.set(`Question ${q + 1} of 2`, item.q);
    [...item.options, 'Not sure'].forEach((o, i) => answers[i].userData.setLabel(o));
    show('quiz');
  }
  function answer(i) {
    right.push(i === QUIZ[q].correct);
    if (++q < QUIZ.length) return ask();
    recommended = startingStep(right);
    marker.position.set((recommended - 1) * 0.82, 1.03, -2.15);
    info.userData.set(`Start at step ${recommended + 1}: ${STEPS[recommended].name}`,
      `You got ${right.filter(Boolean).length} of 2. Look at the marked step.`);
    action.userData.id = 'retake'; action.userData.setLabel('Retake quiz'); action.userData.onSelect = startQuiz; show('result');
  }
  function lesson(i) {
    open = i;
    info.userData.set(`${i + 1}. ${STEPS[i].name}`, STEPS[i].lesson);
    action.userData.id = 'next';
    action.userData.setLabel(i < 2 ? `Next: step ${i + 2}` : 'Go to experiment');
    action.userData.onSelect = () => open < 2 ? lesson(open + 1) : go('experiment');
    show('lesson');
  }
  intro();
  return {
    group, enter() { if (recommended === null) intro(); },
    update(t) { arrow.position.y = Math.sin(t * 3) * 0.03; },
    reset() { recommended = null; intro(); },
    get result() { return recommended; }
  };
}
