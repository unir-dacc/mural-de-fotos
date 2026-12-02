import { Vector3, type IUniform, type Material, type Object3D } from "three";

export const foliageGLSL = /* glsl */ `
  uniform float seasonTime;
  uniform vec3 seasonWind;
  uniform vec3 seasonPointer;
  uniform float seasonInteraction;
  attribute vec3 branchRoot;
  attribute float branchPhase;

  vec3 bendFoliage(vec3 p) {
    float reach = min(1.5, length(p.xz - branchRoot.xz));
    float stiffness = reach * reach * (.23 + p.y * .12);
    float flutter = sin(seasonTime * (1.3 + .25 * sin(branchPhase))
      + branchPhase + p.y * 2.3);
    vec3 delta = p - seasonPointer;
    float distanceToPointer = length(delta);
    float repel = seasonInteraction * (1. - smoothstep(.04, 1.2, distanceToPointer))
      * reach * .42 / max(distanceToPointer, .08);
    return p + delta * repel + stiffness * vec3(
      seasonWind.x * .13 + flutter * .043,
      seasonWind.y * .1 + flutter * .023,
      seasonWind.z * .17 + cos(seasonTime * 1.41 + branchPhase) * .049
    );
  }
`;

export type BendUniforms = {
  seasonTime: IUniform<number>;
  seasonWind: IUniform<Vector3>;
  seasonPointer: IUniform<Vector3>;
  seasonInteraction: IUniform<number>;
};
export type Attachment = { position: Vector3; root: Vector3; phase: number };

export function bendUniforms(): BendUniforms {
  return {
    seasonTime: { value: 0 },
    seasonWind: { value: new Vector3() },
    seasonPointer: { value: new Vector3(100, 100, 100) },
    seasonInteraction: { value: 0 },
  };
}

export function bendMaterial<T extends Material>(material: T, uniforms: BendUniforms) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = foliageGLSL + shader.vertexShader.replace(
      "#include <begin_vertex>", "vec3 transformed = bendFoliage(position);",
    );
  };
  material.customProgramCacheKey = () => "christmas-foliage-v1";
  return material;
}

export function moveUniforms(uniforms: BendUniforms, object: Object3D, time: number, wind: Vector3, pointer: Vector3, interaction: number) {
  uniforms.seasonTime.value = time;
  uniforms.seasonWind.value.copy(wind);
  object.worldToLocal(uniforms.seasonPointer.value.copy(pointer));
  uniforms.seasonInteraction.value = interaction;
}
