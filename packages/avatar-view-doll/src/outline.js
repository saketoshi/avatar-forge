// An outline of even width: the back faces of a second copy of the mesh, pushed out along the normals.
// Scaling a copy up, the other common way, gives thick lines on large parts and thin ones on small parts.
import * as THREE from "three";

/**
 * @param {{color?: string, width?: number, vary?: number, screen?: boolean}} [options] width in scene units (0.012 is a fine
 *   line on a doll 1 unit tall); vary: how much the width wavers along the line (0 = even);
 *   screen: true keeps the line the same thickness on screen at any distance, and width is then a fraction of the
 *   picture's height (0.004 is 2 px on a 500 px tall picture)
 * @returns {THREE.MeshBasicMaterial} one material shared by every outlined mesh; set `userData.width.value` to change the width
 */
export function outlineMaterial({ color = "#5a3a44", width = 0.012, vary = 0, screen = false } = {}) {
  const material = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  const uniform = { value: width };
  material.userData.width = uniform;
  const waver = "( 1.0 + " + vary.toFixed(3) + " * sin( dot( position, vec3( 3.1, 4.7, 2.3 ) ) ) )";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.outlineWidth = uniform;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float outlineWidth;")
      .replace("#include <project_vertex>", screen
        // after projection: step sideways on the screen, scaled by depth so the perspective divide cancels it
        ? "#include <project_vertex>\nvec2 afdDir = normalize( ( normalMatrix * normal ).xy + vec2( 1e-6 ) );\ngl_Position.xy += afdDir * vec2( projectionMatrix[0][0] / projectionMatrix[1][1], 1.0 ) * 2.0 * outlineWidth * gl_Position.w * " + waver + ";"
        // in view space, so a part that was stretched or squashed still gets the same width
        : "#include <project_vertex>\nmvPosition.xyz += normalize( normalMatrix * normal ) * outlineWidth * " + waver + ";\ngl_Position = projectionMatrix * mvPosition;");
  };
  material.customProgramCacheKey = () => "afd-outline-" + vary + (screen ? "-screen" : "");
  return material;
}

/** Adds the outline to a mesh as a child that shares its geometry. Needs smooth normals: a hard edge opens a gap. */
export function addOutline(mesh, material) {
  const line = new THREE.Mesh(mesh.geometry, material);
  line.name = "outline";
  mesh.add(line);
  return line;
}
