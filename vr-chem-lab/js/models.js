/** Simple, crisp 3D hand skeleton + palm overlay so you always see your tracked hand clearly. */
export function simpleHandRig() {
  const g = new THREE.Group();

  const jointMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', depthTest: false, transparent: true, opacity: 0.95 });
  const boneMat = new THREE.LineBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: 0.9 });
  const pinchRing = new THREE.Mesh(
    new THREE.RingGeometry(0.014, 0.022, 24),
    new THREE.MeshBasicMaterial({ color: '#fbbf24', side: THREE.DoubleSide, depthTest: false, transparent: true })
  );
  pinchRing.renderOrder = 952;
  g.add(pinchRing);

  const joints = Array.from({ length: 21 }, (_, idx) => {
    const r = (idx === 4 || idx === 8) ? 0.013 : (idx === 0 ? 0.015 : 0.0085);
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 10), jointMat);
    m.renderOrder = 951;
    g.add(m);
    return m;
  });

  const BONE_PAIRS = [
    [0,1],[1,2],[2,3],[3,4],
    [0,5],[5,6],[6,7],[7,8],
    [5,9],[9,10],[10,11],[11,12],
    [9,13],[13,14],[14,15],[15,16],
    [13,17],[17,18],[18,19],[19,20],[0,17]
  ];
  const lineGeo = new THREE.BufferGeometry();
  const positions = new Float32Array(BONE_PAIRS.length * 2 * 3);
  lineGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const lines = new THREE.LineSegments(lineGeo, boneMat);
  lines.renderOrder = 950;
  lines.frustumCulled = false;
  g.add(lines);

  function updateFromPoints(worldPts, pinchActive, cameraPos) {
    jointMat.color.set(pinchActive ? '#22c55e' : '#38bdf8');
    pinchRing.material.color.set(pinchActive ? '#22c55e' : '#fbbf24');
    pinchRing.scale.setScalar(pinchActive ? 0.8 : 1.15);

    for (let i = 0; i < 21; i++) {
      joints[i].position.copy(worldPts[i]);
    }
    BONE_PAIRS.forEach(([a, b], idx) => {
      const pa = worldPts[a], pb = worldPts[b];
      const base = idx * 6;
      positions[base] = pa.x; positions[base + 1] = pa.y; positions[base + 2] = pa.z;
      positions[base + 3] = pb.x; positions[base + 4] = pb.y; positions[base + 5] = pb.z;
    });
    lineGeo.attributes.position.needsUpdate = true;

    // Position pinch ring right between thumb tip (4) and index tip (8)
    pinchRing.position.lerpVectors(worldPts[4], worldPts[8], 0.5);
    if (cameraPos) pinchRing.lookAt(cameraPos);
  }

  return { group: g, updateFromPoints };
}