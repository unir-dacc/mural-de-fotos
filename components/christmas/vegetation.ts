import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshDepthMaterial, MeshStandardMaterial, RGBADepthPacking,
  Vector3, type IUniform, type Material, type Object3D,
} from "three";
import { branchPhase, seededRandom } from "@/lib/christmas/physics";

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

function bendMaterial<T extends Material>(material: T, uniforms: BendUniforms) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = foliageGLSL + shader.vertexShader.replace(
      "#include <begin_vertex>", "vec3 transformed = bendFoliage(position);",
    );
  };
  material.customProgramCacheKey = () => "christmas-foliage-v1";
  return material;
}

class FoliageGeometry {
  positions: number[] = [];
  colors: number[] = [];
  roots: number[] = [];
  phases: number[] = [];

  triangle(a: Vector3, b: Vector3, c: Vector3, shade: Color, from: Attachment) {
    for (const p of [a, b, c]) {
      this.positions.push(p.x, p.y, p.z);
      this.colors.push(shade.r, shade.g, shade.b);
      this.roots.push(from.root.x, from.root.y, from.root.z);
      this.phases.push(from.phase);
    }
  }

  mesh(uniforms: BendUniforms, roughness: number) {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(this.colors), 3));
    geometry.setAttribute("branchRoot", new BufferAttribute(new Float32Array(this.roots), 3));
    geometry.setAttribute("branchPhase", new BufferAttribute(new Float32Array(this.phases), 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    if (geometry.boundingSphere) geometry.boundingSphere.radius += .55;
    return new Mesh(geometry, bendMaterial(new MeshStandardMaterial({
      vertexColors: true, side: DoubleSide, roughness,
    }), uniforms));
  }
}

function tube(builder: FoliageGeometry, start: Vector3, end: Vector3, from: Attachment, radius: number, endRadius: number, sides: number, color: Color) {
  const axis = end.clone().sub(start).normalize();
  const u = axis.clone().cross(new Vector3(0, 0, 1)).normalize();
  if (u.lengthSq() < .1) u.set(1, 0, 0);
  const v = axis.clone().cross(u);
  for (let i = 0; i < sides; i++) {
    const a = i * Math.PI * 2 / sides;
    const b = (i + 1) * Math.PI * 2 / sides;
    const e1 = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
    const e2 = u.clone().multiplyScalar(Math.cos(b)).addScaledVector(v, Math.sin(b));
    const p = start.clone().addScaledVector(e1, radius);
    const q = start.clone().addScaledVector(e2, radius);
    const r = end.clone().addScaledVector(e1, endRadius);
    const s = end.clone().addScaledVector(e2, endRadius);
    const bark = color.clone().multiplyScalar(.74 + (i % 5) * .105);
    builder.triangle(p, q, r, bark, from);
    builder.triangle(r, q, s, bark, from);
  }
}

function needles(builder: FoliageGeometry, start: Vector3, tip: Vector3, from: Attachment, density: number, random: () => number, color: Color) {
  const axis = tip.clone().sub(start).normalize();
  const n = new Vector3(-axis.z, 0, axis.x).normalize();
  const binormal = axis.clone().cross(n);
  for (let i = 0; i < density; i++) {
    const t = (i + random()) / density;
    const spin = i * 2.399963 + random() * .6;
    const radial = n.clone().multiplyScalar(Math.cos(spin)).addScaledVector(binormal, Math.sin(spin));
    const base = start.clone().lerp(tip, t).addScaledVector(radial, .004);
    const needleLength = (.045 + random() * .078) * (1 - t * .48);
    const apex = base.clone().addScaledVector(axis, needleLength * 1.08).addScaledVector(radial, needleLength);
    const middle = base.clone().lerp(apex, .42);
    const width = axis.clone().cross(radial).multiplyScalar(.004 + random() * .004);
    const ridge = middle.clone().addScaledVector(radial, .0028);
    const shade = color.clone().multiplyScalar(.58 + random() * .75);
    const edge = middle.clone().add(width);
    const other = middle.clone().sub(width);
    builder.triangle(base, edge, ridge, shade, from);
    builder.triangle(edge, apex, ridge, shade, from);
    const lit = shade.clone().multiplyScalar(1.18);
    builder.triangle(base, ridge, other, lit, from);
    builder.triangle(other, ridge, apex, lit, from);
  }
}

export function createPine(detail: number) {
  const model = new Group();
  const uniforms = bendUniforms();
  const needleGeometry = new FoliageGeometry();
  const barkGeometry = new FoliageGeometry();
  const random = seededRandom(6693);
  const attachmentPoints: Attachment[] = [];
  const needleColors = ["#315d36", "#44754b", "#214832", "#52794a", "#66894e"].map((color) => new Color(color));
  const bark = new Color("#58412b");
  const trunkRoot = { position: new Vector3(), root: new Vector3(), phase: 0 };

  for (let i = 0; i < 14; i++) {
    const y = i * .285;
    const start = new Vector3(Math.sin(y * 1.1) * .035, y, Math.sin(y * 2) * .026);
    const end = new Vector3(Math.sin((y + .285) * 1.1) * .035, y + .285, Math.sin((y + .285) * 2) * .026);
    tube(barkGeometry, start, end, trunkRoot, .115 - i * .0078, .11 - i * .0075, 11, bark);
  }

  const layers = 9 + Math.round(detail);
  for (let yIndex = 0; yIndex < layers; yIndex++) {
    const heightFraction = yIndex / layers;
    const y = .44 + 3.46 * heightFraction;
    const radius = 1.42 * Math.pow(1 - heightFraction, .82) + .06;
    const branches = Math.max(4, 9 - Math.floor(heightFraction * 4));
    for (let i = 0; i < branches; i++) {
      const angle = i * Math.PI * 2 / branches + yIndex * 2.4 + random() * .34;
      const direction = new Vector3(Math.cos(angle), 0, Math.sin(angle));
      const lateral = new Vector3(-direction.z, 0, direction.x);
      const root = new Vector3(Math.sin(y * 1.1) * .035, y + random() * .13, Math.sin(y * 2) * .026);
      const reach = radius * (.74 + random() * .31);
      const end = root.clone().addScaledVector(direction, reach).addScaledVector(lateral, (random() - .5) * .22);
      end.y += .01 + heightFraction * .15 + (random() - .5) * .14;
      const middle = root.clone().lerp(end, .52);
      middle.y -= reach * (.10 + random() * .11);
      const attach = { position: end, root, phase: branchPhase(random) };
      attachmentPoints.push({ ...attach, position: middle.clone().lerp(end, .76) });
      tube(barkGeometry, root, middle, attach, .024 * (1 - heightFraction) + .006, .012, 5, bark);
      tube(barkGeometry, middle, end, attach, .012, .003, 4, bark);
      const color = needleColors[Math.floor(random() * needleColors.length)];

      const sprays = 6 + Math.round(detail);
      for (let j = 0; j < sprays; j++) {
        const t = .24 + .74 * j / sprays;
        const branchlet = t < .52 ? root.clone().lerp(middle, t / .52) : middle.clone().lerp(end, (t - .52) / .48);
        const extension = Math.pow(1 - t, .74) * reach * (.38 + random() * .20);
        for (const side of [-1, 1]) {
          const tip = branchlet.clone().addScaledVector(direction, extension * .73)
            .addScaledVector(lateral, side * extension).add(new Vector3(0, extension * (.26 + random() * .31), 0));
          const elbow = branchlet.clone().lerp(tip, .48);
          elbow.y -= .08 * extension;
          tube(barkGeometry, branchlet, elbow, attach, .005, .0025, 3, bark);
          needles(needleGeometry, branchlet, elbow, attach, 3 + detail * 2, random, color);
          needles(needleGeometry, elbow, tip, attach, 5 + detail * 2, random, color);
          if (detail > 2) {
            const feather = elbow.clone().lerp(tip, .7).addScaledVector(lateral, -side * extension * .30);
            feather.y += extension * .26;
            needles(needleGeometry, elbow, feather, attach, 3 + detail, random, color);
          }
        }
      }
      needles(needleGeometry, middle, end, attach, 22 + detail * 5, random, color);
    }
  }

  const foliage = needleGeometry.mesh(uniforms, .87);
  foliage.receiveShadow = true;
  const shadow = bendMaterial(new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide }), uniforms);
  foliage.customDepthMaterial = shadow;
  foliage.castShadow = true;
  const wood = barkGeometry.mesh(uniforms, .98);
  wood.customDepthMaterial = shadow;
  wood.castShadow = true;
  wood.receiveShadow = true;
  model.add(wood, foliage);
  // A thin helix follows the canopy and carries the bulbs.
  const cable = new FoliageGeometry();
  const lights: Attachment[] = [];
  const steps = 185;
  const startPoint = new Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = .52 + t * 3.28;
    const angle = t * Math.PI * 2 * 5.15;
    const radius = 1.26 * Math.pow(1 - t, .83) + .060;
    const position = new Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    const point = { position, root: new Vector3(0, y, 0), phase: angle };
    if (i > 0) tube(cable, startPoint, position, point, .0038, .0038, 3, new Color("#253625"));
    if (i % (detail > 3 ? 3 : 4) === 0) lights.push(point);
    startPoint.copy(position);
  }
  model.add(cable.mesh(uniforms, .82));
  return { model, uniforms, attachmentPoints, lights };
}

export function createGarland(aspect: number, detail: number) {
  const group = new Group();
  const needlesGeo = new FoliageGeometry();
  const vines = new FoliageGeometry();
  const random = seededRandom(9321);
  const uniforms = bendUniforms();
  const green = new Color("#235438");
  const twig = new Color("#473024");
  const bulbs: Attachment[] = [];
  const count = Math.ceil(aspect * 12);
  const curve = (t: number) => new Vector3((t - .5) * aspect, -.012 - Math.abs(Math.sin(t * Math.PI * 6)) * .026, 0);
  for (let i = 0; i < count; i++) {
    const t = i / count;
    const start = curve(t);
    const end = curve((i + 1) / count);
    const carrier = { position: end, root: start.clone().add(new Vector3(-.36, 0, 0)), phase: branchPhase(random) };
    tube(vines, start, end, carrier, .009, .009, 5, twig);
    for (let n = 0; n < 6; n++) {
      const root = start.clone().lerp(end, n / 6);
      const tip = root.clone().add(new Vector3((random() - .5) * .13, -.019 - random() * .043, (random() - .5) * .13));
      needles(needlesGeo, root, tip, carrier, 7 + detail * 2, random, green);
    }
    if (i % 2 === 0) bulbs.push({ ...carrier, position: end.clone().add(new Vector3(0, -.037, .012)) });
  }

  group.add(vines.mesh(uniforms, .83), needlesGeo.mesh(uniforms, .9));
  return { group, uniforms, bulbs };
}

export function moveUniforms(uniforms: BendUniforms, object: Object3D, time: number, wind: Vector3, pointer: Vector3, interaction: number) {
  uniforms.seasonTime.value = time;
  uniforms.seasonWind.value.copy(wind);
  object.worldToLocal(uniforms.seasonPointer.value.copy(pointer));
  uniforms.seasonInteraction.value = interaction;
}
