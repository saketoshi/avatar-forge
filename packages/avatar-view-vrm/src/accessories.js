// Small props built from primitives and fixed to the head: glasses, a hair clip, a bow standing in for a bandana.
// Positions are found by casting rays at the loaded model, so they sit on the surface whatever the base model is.
import * as THREE from "three";

const hit = (meshes, origin, direction) => {
  const ray = new THREE.Raycaster(origin, direction.clone().normalize(), 0, 2);
  return ray.intersectObjects(meshes, false)[0]?.point ?? null;
};

/** Centres of the two irises, measured from the mesh: eye bones sit too close together to place glasses by. */
function irisCentres(meshes) {
  const sums = { left: [new THREE.Vector3(), 0, -Infinity], right: [new THREE.Vector3(), 0, -Infinity] };
  const v = new THREE.Vector3();
  for (const mesh of meshes) {
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const position = mesh.geometry.getAttribute("position"), index = mesh.geometry.getIndex();
    const ranges = Array.isArray(mesh.material)
      ? mesh.geometry.groups.filter((g) => /EyeIris/i.test(materials[g.materialIndex]?.name ?? "") && !materials[g.materialIndex].isOutline)
      : /EyeIris/i.test(materials[0].name) ? [{ start: 0, count: index ? index.count : position.count }] : [];
    for (const { start, count } of ranges) {
      for (let i = start; i < start + count; i++) {
        mesh.getVertexPosition(index ? index.getX(i) : i, v).applyMatrix4(mesh.matrixWorld); // skinned, so it is where the eye is drawn
        const side = v.x > 0 ? sums.left : sums.right;
        side[0].add(v); side[1]++; side[2] = Math.max(side[2], v.z);
      }
    }
  }
  if (!sums.left[1] || !sums.right[1]) return null;
  const centre = ([sum, n, z]) => { const c = sum.clone().divideScalar(n); c.z = z; return c; };
  return { l: centre(sums.left), r: centre(sums.right) };
}

/**
 * @param {import("@pixiv/three-vrm").VRM} vrm in its rest pose, already facing +Z
 * @param {{kind?: string, color?: string}} accessory appearance.style.accessory
 * @returns {string|null} what was added
 */
export function addAccessory(vrm, accessory) {
  const kind = accessory?.kind;
  if (!kind || kind === "none") return null;
  const head = vrm.humanoid.getRawBoneNode("head");
  if (!head) return null;
  vrm.scene.updateMatrixWorld(true);
  const meshes = [];
  vrm.scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const eyes = irisCentres(meshes);
  if (!eyes) return null;
  const { l, r } = eyes;
  const centre = l.clone().add(r).multiplyScalar(0.5);
  const span = l.distanceTo(r);
  const material = new THREE.MeshBasicMaterial({ color: accessory.color ?? "#333333" });
  const group = new THREE.Group();
  group.name = `afv3-${kind}`;

  if (kind === "glasses") {
    const z = Math.max(l.z, r.z) + span * 0.2;
    const radius = span * 0.43, tube = span * 0.03;
    for (const eye of [l, r]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 40), material);
      rim.scale.y = 0.8;
      rim.position.set(eye.x, eye.y, z);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(radius, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false }));
      lens.scale.y = 0.8;
      lens.position.copy(rim.position);
      group.add(rim, lens);
    }
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(tube, tube, span * 0.16, 6), material);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(centre.x, centre.y + span * 0.02, z);
    group.add(bridge);
    for (const side of [-1, 1]) {
      const temple = new THREE.Mesh(new THREE.CylinderGeometry(tube * 0.8, tube * 0.8, span * 1.1, 6), material);
      temple.rotation.x = Math.PI / 2;
      temple.position.set(centre.x + side * (span * 0.5 + radius), centre.y + span * 0.02, z - span * 0.55);
      group.add(temple);
    }
  } else {
    // on the hair: up and to the avatar's left for a clip, higher for the bow
    const bow = kind !== "hairclip";
    const direction = bow ? new THREE.Vector3(0.45, 0.8, 0.45) : new THREE.Vector3(0.62, 0.42, 0.66);
    const inside = centre.clone().add(new THREE.Vector3(0, span * 0.3, -span * 0.6));
    const origin = inside.clone().add(direction.clone().normalize().multiplyScalar(0.6));
    const at = hit(meshes, origin, direction.clone().negate());
    if (!at) return null;
    const out = direction.clone().normalize();
    group.position.copy(at).add(out.clone().multiplyScalar(span * 0.04));
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), out);
    if (bow) {
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.ConeGeometry(span * 0.4, span * 0.75, 16), material);
        wing.rotation.z = side * Math.PI / 2;
        wing.position.x = side * span * 0.44;
        wing.scale.z = 0.45;
        group.add(wing);
      }
      const knot = new THREE.Mesh(new THREE.SphereGeometry(span * 0.16, 12, 10), material);
      group.add(knot);
    } else {
      const clip = new THREE.Mesh(new THREE.CapsuleGeometry(span * 0.07, span * 0.42, 4, 10), material);
      clip.rotation.z = Math.PI / 2.6;
      clip.scale.z = 0.5;
      group.add(clip);
    }
  }
  head.attach(group); // the group has no parent yet, so its position is in world space; attach keeps it and follows the head
  return `${kind} (${group.children.length} parts)`;
}
