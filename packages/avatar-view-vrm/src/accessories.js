// Small props built from primitives and fixed to the head: glasses, a hair clip, a dotted bandana (a bow for anything else).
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
  } else if (kind === "bandana") {
    // a band over the top of the head from ear to ear, laid on the hair by casting rays inwards, and a knot at one side
    const inside = centre.clone().add(new THREE.Vector3(0, span * 0.35, -span * 1.1));
    const points = [];
    for (let i = 0; i <= 8; i++) {
      const angle = Math.PI * (0.06 + 0.88 * (i / 8)); // from the avatar's left ear, over the top, to the right ear
      const out = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0.32 * Math.sin(angle)).normalize();
      const at = hit(meshes, inside.clone().add(out.clone().multiplyScalar(0.6)), out.clone().negate());
      if (at) points.push(at.add(out.multiplyScalar(span * 0.05)));
    }
    if (points.length < 5) return null;
    const band = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 48, span * 0.19, 10), material);
    group.add(band);
    const dots = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const curve = new THREE.CatmullRomCurve3(points);
    for (let i = 1; i < 12; i++) {
      const p = curve.getPoint(i / 12), next = curve.getPoint(i / 12 + 0.01);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(span * 0.045, 8, 6), dots);
      const forward = new THREE.Vector3(0, 0.25, 1).normalize();
      dot.position.copy(p).add(forward.multiplyScalar(span * 0.17)).add(next.sub(p).normalize().multiplyScalar(i % 2 ? span * 0.02 : 0));
      dot.position.y += (i % 2 ? 1 : -1) * span * 0.05;
      group.add(dot);
    }
    const knotAt = points[1];
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(span * 0.26, span * 0.55, 12), material);
      wing.position.copy(knotAt).add(new THREE.Vector3(span * 0.22, side * span * 0.3 - span * 0.1, 0));
      wing.rotation.z = side > 0 ? Math.PI : 0;
      wing.rotation.x = 0.3;
      wing.scale.z = 0.5;
      group.add(wing);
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

function markTexture(draw) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const c = canvas.getContext("2d");
  c.lineCap = c.lineJoin = "round";
  draw(c);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Comic marks beside the head: a vein for anger, a sweat drop for worry. Hair often hides the brows of these models,
 * so the marks carry the feeling when the brows cannot.
 * @returns {{update(levels: {angry: number, worried: number}, t: number): void}|null}
 */
export function addEmotionMarks(vrm) {
  const head = vrm.humanoid.getRawBoneNode("head");
  if (!head) return null;
  vrm.scene.updateMatrixWorld(true);
  const meshes = [];
  vrm.scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const eyes = irisCentres(meshes);
  if (!eyes) return null;
  const centre = eyes.l.clone().add(eyes.r).multiplyScalar(0.5), span = eyes.l.distanceTo(eyes.r);
  const sprite = (texture, x, y, size) => {
    const mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, opacity: 0, depthTest: false }));
    mark.position.set(centre.x + x * span, centre.y + y * span, centre.z + span * 0.4);
    mark.scale.setScalar(size * span);
    mark.renderOrder = 10;
    mark.userData.size = size * span;
    head.attach(mark);
    return mark;
  };
  const vein = sprite(markTexture((c) => {
    c.strokeStyle = "#e5342b"; c.lineWidth = 13;
    for (let i = 0; i < 4; i++) {
      c.save(); c.translate(64, 64); c.rotate((Math.PI / 2) * i);
      c.beginPath(); c.moveTo(14, 46); c.quadraticCurveTo(14, 14, 46, 14); c.stroke();
      c.restore();
    }
  }), 1.3, 1.4, 1.0);
  const drop = sprite(markTexture((c) => {
    c.fillStyle = "#8fd0f4"; c.strokeStyle = "#4a9fd0"; c.lineWidth = 6;
    c.beginPath(); c.moveTo(64, 14); c.bezierCurveTo(98, 62, 100, 112, 64, 112); c.bezierCurveTo(28, 112, 30, 62, 64, 14); c.fill(); c.stroke();
    c.fillStyle = "#ffffffcc"; c.beginPath(); c.ellipse(52, 84, 7, 12, 0.3, 0, Math.PI * 2); c.fill();
  }), -1.5, 0.75, 0.8);
  return {
    update({ angry, worried }, t) {
      vein.material.opacity = Math.min(1, Math.max(0, (angry - 0.35) * 2.2));
      vein.scale.setScalar(vein.userData.size * (1 + 0.1 * Math.sin(t * 9)));
      drop.material.opacity = Math.min(1, Math.max(0, (worried - 0.35) * 2.2));
      drop.scale.set(drop.userData.size * 0.8, drop.userData.size * (1 + 0.06 * Math.sin(t * 3)), 1);
    },
  };
}
