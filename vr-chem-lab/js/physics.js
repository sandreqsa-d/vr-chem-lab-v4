// js/physics.js — 6-DOF Wrist Orientation from Hand Landmarks + Fluid Slosh & Vessel Dynamics
import * as THREE from '../vendor/three.module.min.js';

const _xAxis = new THREE.Vector3();
const _yAxis = new THREE.Vector3();
const _zAxis = new THREE.Vector3();
const _rotMat = new THREE.Matrix4();
const _euler = new THREE.Euler();

/**
 * Computes full 3D wrist orientation (Quaternion + Euler pitch/yaw/roll) from 21 MediaPipe landmarks.
 * Landmarks: 0 = Wrist, 5 = Index MCP, 9 = Middle MCP, 17 = Pinky MCP.
 */
export function computeWristOrientation(lm, isLeft = false) {
  const w = lm[0];
  const idx = lm[5];
  const mid = lm[9];
  const pnk = lm[17];

  // Forward vector along fingers (wrist -> middle knuckle), mapped to Three.js world space
  _yAxis.set(mid.x - w.x, -(mid.y - w.y), -(mid.z - w.z)).normalize();

  // Across-palm vector (pinky -> index for right hand, reversed for left hand)
  if (isLeft) {
    _xAxis.set(pnk.x - idx.x, -(pnk.y - idx.y), -(pnk.z - idx.z)).normalize();
  } else {
    _xAxis.set(idx.x - pnk.x, -(idx.y - pnk.y), -(idx.z - pnk.z)).normalize();
  }

  // Palm normal (outward from back of hand)
  _zAxis.crossVectors(_xAxis, _yAxis).normalize();
  // Re-orthogonalize X
  _xAxis.crossVectors(_yAxis, _zAxis).normalize();

  _rotMat.makeBasis(_xAxis, _yAxis, _zAxis);
  const quat = new THREE.Quaternion().setFromRotationMatrix(_rotMat);
  _euler.setFromQuaternion(quat, 'YXZ');

  return {
    quaternion: quat,
    pitch: _euler.x,
    yaw: _euler.y,
    roll: _euler.z
  };
}

/**
 * Physics body & liquid slosh simulator for each glassware vessel on the bench.
 */
export function createVesselPhysics(restY) {
  return {
    velocity: new THREE.Vector3(),
    angularVel: new THREE.Vector3(),
    sloshAngle: new THREE.Vector2(0, 0), // X/Z wave tilt of liquid surface
    sloshVel: new THREE.Vector2(0, 0),
    restY,
    grounded: true
  };
}

export function stepVesselPhysics(item, phys, targetPos, targetQuat, isHeld, dt) {
  const k = Math.min(1, dt * 18);
  const prevPos = item.position.clone();

  if (isHeld) {
    phys.grounded = false;
    // Spring-damper follow so heavy glass vessels carry realistic momentum
    const force = targetPos.clone().sub(item.position).multiplyScalar(140);
    phys.velocity.addScaledVector(force, dt);
    phys.velocity.multiplyScalar(Math.exp(-14 * dt));
    item.position.addScaledVector(phys.velocity, dt);

    // Smoothly track 3D wrist pitch, yaw, and roll
    item.quaternion.slerp(targetQuat, k);
  } else {
    // Gravity drop & settle upright on bench
    if (item.position.y > phys.restY + 0.001) {
      phys.velocity.y -= 9.8 * dt;
      item.position.addScaledVector(phys.velocity, dt);
      if (item.position.y <= phys.restY) {
        item.position.y = phys.restY;
        phys.velocity.set(0, 0, 0);
        phys.grounded = true;
      }
    }
    // Right itself smoothly when placed down
    const upright = new THREE.Quaternion();
    item.quaternion.slerp(upright, Math.min(1, dt * 12));
  }

  // Compute linear acceleration to drive liquid sloshing inside the vessel
  const actualVel = item.position.clone().sub(prevPos).divideScalar(Math.max(dt, 0.001));
  const accelX = THREE.MathUtils.clamp(actualVel.x * 0.45, -0.6, 0.6);
  const accelZ = THREE.MathUtils.clamp(actualVel.z * 0.45, -0.6, 0.6);

  // Damped harmonic oscillator for liquid surface wave
  phys.sloshVel.x += (-28 * phys.sloshAngle.x - 4.5 * phys.sloshVel.x + accelZ) * dt;
  phys.sloshVel.y += (-28 * phys.sloshAngle.y - 4.5 * phys.sloshVel.y - accelX) * dt;
  phys.sloshAngle.addScaledVector(phys.sloshVel, dt);
}

/**
 * Returns the world-space tilt angle (radians) from upright (0 = upright, PI/2 = horizontal).
 */
export function getTiltAngle(obj) {
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(obj.quaternion);
  return Math.acos(THREE.MathUtils.clamp(up.y, -1, 1));
}