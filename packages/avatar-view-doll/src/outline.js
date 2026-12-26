// An outline of even width: the back faces of a second copy of the mesh, pushed out along the normals.
// Scaling a copy up, the other common way, gives thick lines on large parts and thin ones on small parts.
import * as THREE from "three";

/**
 * @param {{color?: string, width?: number}} [options] width in scene units (0.012 is a fine line on a doll 1 unit tall)
 * @returns {THREE.MeshBasicMaterial} one material shared by every outlined mesh; set `userData.width.value` to change the width
 */
export function outlineMaterial({ color = "#5a3a44", width = 0.012, vary = 0 } = {}) {
  const material = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  const uniform = { value: width };
  material.userData.width = uniform;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.outlineWidth = uniform;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float outlineWidth;")
      // in view space, so a part that was stretched or squashed still gets the same width
      .replace("#include <project_vertex>", "#include <project_vertex>\nmvPosition.xyz += normalize( normalMatrix * normal ) * outlineWidth * ( 1.0 + " + vary.toFixed(3) + " * sin( dot( position, vec3( 3.1, 4.7, 2.3 ) ) ) );\ngl_Position = projectionMatrix * mvPosition;");
  };
  material.customProgramCacheKey = () => "afd-outline-" + vary;
  return material;
}

/** Adds the outline to a mesh as a child that shares its geometry. Needs smooth normals: a hard edge opens a gap. */
export function addOutline(mesh, material) {
  const line = new THREE.Mesh(mesh.geometry, material);
  line.name = "outline";
  mesh.add(line);
  return line;
}
