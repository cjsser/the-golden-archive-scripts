/**
 * Staged integration helper for the archive's installed Three.js r180.
 * Applies one shader blend to the same geometry; retains every imported texture.
 * Opaque MeshStandardMaterial only. Review actual Meshy material types before use.
 * No ownership of textures or original materials is assumed by this controller.
 */
export function createSurfaceBlend(THREE, root, {
  initial = 0,
  plasterColor = 0xe8e8e8,
  plasterRoughness = 0.9,
} = {}) {
  const blend = { value: THREE.MathUtils.clamp(initial, 0, 1) };
  const plaster = { value: new THREE.Color(plasterColor) };
  const roughness = { value: plasterRoughness };
  const assignments = [];
  const clones = new Map();
  let disposed = false;

  // Validate before changing the scene, so unsupported materials cannot leave a
  // partially installed controller. Meshy's standard metallic/roughness export
  // is the intended input; transmission/unlit/custom shaders require review.
  root.traverse(object => {
    if (!object.isMesh) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!material?.isMeshStandardMaterial || material.isMeshPhysicalMaterial) {
        throw new Error(`Surface blend requires MeshStandardMaterial: ${material?.type}`);
      }
      if (material.transparent || material.alphaHash || material.alphaTest > 0) {
        throw new Error('Surface blend requires an opaque sculpture material.');
      }
    }
  });

  const clone = source => {
    if (clones.has(source)) return clones.get(source);
    const material = source.clone();
    const priorCompile = source.onBeforeCompile;
    const priorKey = source.customProgramCacheKey();
    material.name = `${source.name || 'sculpture'} / plaster-colour blend`;
    material.onBeforeCompile = (shader, renderer) => {
      priorCompile.call(material, shader, renderer);
      shader.uniforms.uArchiveSurfaceBlend = blend;
      shader.uniforms.uArchivePlasterColor = plaster;
      shader.uniforms.uArchivePlasterRoughness = roughness;
      const patch = (needle, replacement) => {
        if (!shader.fragmentShader.includes(needle)) {
          throw new Error(`Three.js shader contract changed: ${needle}`);
        }
        shader.fragmentShader = shader.fragmentShader.replace(needle, replacement);
      };
      patch('#include <common>', `#include <common>
uniform float uArchiveSurfaceBlend;
uniform vec3 uArchivePlasterColor;
uniform float uArchivePlasterRoughness;`);
      // map_fragment has already decoded colour textures through GLTFLoader's
      // sRGB texture annotation. Blend in the renderer's linear working space.
      patch('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb = mix(uArchivePlasterColor, diffuseColor.rgb, uArchiveSurfaceBlend);`);
      patch('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(uArchivePlasterRoughness, roughnessFactor, uArchiveSurfaceBlend);`);
      patch('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
metalnessFactor *= uArchiveSurfaceBlend;`);
      patch('#include <normal_fragment_maps>', `vec3 archiveSculptureNormal = normal;
#include <normal_fragment_maps>
normal = normalize(mix(archiveSculptureNormal, normal, uArchiveSurfaceBlend));`);
      patch('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance *= uArchiveSurfaceBlend;`);
    };
    material.customProgramCacheKey = () => `${priorKey}|archive-surface-r180-v1`;
    clones.set(source, material);
    return material;
  };

  root.traverse(object => {
    if (!object.isMesh) return;
    assignments.push([object, object.material]);
    object.material = Array.isArray(object.material)
      ? object.material.map(clone)
      : clone(object.material);
  });

  return {
    get value() { return blend.value; },
    set(value) {
      if (!disposed) blend.value = THREE.MathUtils.clamp(value, 0, 1);
    },
    materials: [...clones.values()],
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const [object, original] of assignments) object.material = original;
      for (const material of clones.values()) material.dispose();
      // Shared textures belong to the asset owner. Do not dispose them here.
    },
  };
}
