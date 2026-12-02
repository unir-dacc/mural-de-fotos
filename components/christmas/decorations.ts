import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CubicBezierCurve3, CylinderGeometry,
  DoubleSide, ExtrudeGeometry, Group, InstancedMesh, LatheGeometry, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, Object3D, Points, RepeatWrapping, ShaderMaterial, SRGBColorSpace, Shape,
  SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from "three";
import { advancePendulum, bendBranch, pointerFalloff, seededRandom } from "@/lib/christmas/physics";
import type { Attachment, BendUniforms } from "./vegetation";

export function surfaceTexture(size: number, seed: number, type: "paper" | "ribbon") {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.round(size);
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(canvas.width, canvas.height);
  const random = seededRandom(seed);
  const n = canvas.width;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const grain = Math.cos(x * 2.5) * .055 + Math.sin(y * 1.7) * .04;
      const sample = (type === "ribbon" ? .91 : .86) + grain - random() * .11;
      const i = (y * n + x) * 4;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = Math.round(sample * 255);
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

export function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d")!;
  const light = context.createRadialGradient(32, 32, 0, 32, 32, 31);
  light.addColorStop(0, "rgba(255,255,255,.92)");
  light.addColorStop(.23, "rgba(255,255,255,.44)");
  light.addColorStop(.63, "rgba(255,255,255,.12)");
  light.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = light;
  context.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}

function starGeometry(radius: number, depth: number) {
  const shape = new Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI * .5 + Math.PI * i / 5;
    const r = i % 2 ? radius * .43 : radius;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const star = new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: radius * .085, bevelThickness: depth * .65, bevelSegments: 2, steps: 1 });
  star.translate(0, 0, -depth / 2);
  return star;
}

function crownStar(reflections: number) {
  const star = new Group();
  const radius = .235;
  const bronze = new MeshPhysicalMaterial({
    color: "#bd7b25", metalness: .68, roughness: .29,
    emissive: "#cf7a25", emissiveIntensity: .19, envMapIntensity: reflections,
  });
  star.add(new Mesh(starGeometry(radius, .055), bronze));
  const points = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      points.push(0, 0, side * .106);
      for (const corner of [i, (i+1)%10]) {
        const angle = Math.PI * .5 + corner * Math.PI / 5;
        const size = radius * (corner % 2 === 0 ? .95 : .42);
        points.push(Math.cos(angle)*size, Math.sin(angle)*size, side*.035);
      }
    }
  }
  const geometry = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
  geometry.computeVertexNormals();
  const gold = new MeshPhysicalMaterial({
    color: "#efb955", metalness: .77, roughness: .23, side: DoubleSide,
    emissive: "#fbb25d", emissiveIntensity: .11, envMapIntensity: reflections,
  });
  star.add(new Mesh(geometry, gold));
  const rim = new Mesh(new TorusGeometry(.050, .0045, 5, 22), bronze);
  rim.position.z = .108;
  star.add(rim);
  const stud = new Mesh(new SphereGeometry(.022, 10, 7), gold);
  stud.position.z = .112;
  star.add(stud);
  return star;
}

function bellGeometry() {
  return new LatheGeometry([
    new Vector2(.12, .82), new Vector2(.44, .67), new Vector2(.57, .18),
    new Vector2(.69, -.42), new Vector2(.92, -.65), new Vector2(.91, -.71),
    new Vector2(.74, -.70), new Vector2(.54, -.39),
  ], 16);
}

function pineconeGeometry() {
  const scales = Array.from({ length: 22 }, (_, i) => {
    const angle = i*2.399963;
    const reach = .56 * Math.sin(Math.PI * (i+3)/27);
    const scale = new SphereGeometry(.39, 6, 4).scale(1.2, .51, .75);
    scale.rotateY(-angle);
    return scale.translate(Math.cos(angle)*reach, .88 - i*.078, Math.sin(angle)*reach);
  });
  const cone = mergeGeometries(scales);
  scales.forEach((scale) => scale.dispose());
  return cone;
}

function bowGeometry() {
  const loops: BufferGeometry[] = [-1, 1].map((side) => new TubeGeometry(new CubicBezierCurve3(
    new Vector3(), new Vector3(side*1.4,.94,-.05), new Vector3(side*1.68,-.52,.38),
    new Vector3(side*.05,0,.07),
  ), 14, .19, 6, false).scale(1,1,.52));
  loops.push(new SphereGeometry(.3, 8, 5));
  const geometry = mergeGeometries(loops);
  loops.forEach((loop) => loop.dispose());
  return geometry;
}

export function createTreeDecor(points: Attachment[], detail: number, reflections: number) {
  const root = new Group();
  const random = seededRandom(781);
  const chosen = points.filter((_, i) => i % (detail > 2 ? 2 : 3) === 0);
  const kinds = [
    { geometry: new SphereGeometry(1, 24, 16), material: new MeshPhysicalMaterial({ color: "#9b1428", roughness: .18, metalness: .21, clearcoat: 1, clearcoatRoughness: .075, envMapIntensity: reflections }) },
    { geometry: new SphereGeometry(1, 24, 16), material: new MeshPhysicalMaterial({ color: "#ceaa67", metalness: .88, roughness: .23, envMapIntensity: reflections }) },
    { geometry: bellGeometry(), material: new MeshPhysicalMaterial({ color: "#d6be8c", roughness: .32, metalness: .72, side: DoubleSide, envMapIntensity: reflections }) },
    { geometry: starGeometry(1, .23), material: new MeshPhysicalMaterial({ color: "#f5dfb2", roughness: .28, metalness: .54, clearcoat: .8, envMapIntensity: reflections }) },
    { geometry: new SphereGeometry(1, 24, 16), material: new MeshPhysicalMaterial({ color: "#f6eddd", metalness: .06, roughness: .47, clearcoat: .58, envMapIntensity: reflections }) },
    { geometry: pineconeGeometry(), material: new MeshStandardMaterial({ color: "#845733", roughness: .78 }) },
    { geometry: bowGeometry(), material: new MeshPhysicalMaterial({ color: "#9a2b3d", roughness: .48, sheen: .85, sheenColor: new Color("#e9918f") }) },
  ];
  const decor = kinds.map(({ geometry, material }, kind) => {
    const mesh = new InstancedMesh(geometry, material, chosen.filter((_, i) => i % kinds.length === kind).length);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    root.add(mesh);
    return mesh;
  });
  const wire = new InstancedMesh(new CylinderGeometry(1, 1, 1, 5), new MeshStandardMaterial({ color: "#ad8759", metalness: .68, roughness: .4 }), chosen.length);
  const ferrules = new InstancedMesh(new CylinderGeometry(.017, .023, .032, 9), new MeshStandardMaterial({ color: "#c4a464", metalness: .8, roughness: .27 }), chosen.length);
  wire.frustumCulled = ferrules.frustumCulled = false;
  root.add(wire, ferrules);
  const topper = crownStar(reflections);
  topper.position.set(-.035, 4.12, 0);
  topper.rotation.y = .27;
  root.add(topper);

  const ornamentStates = chosen.map((anchor, index) => ({
    ...anchor, index, length: .11 + random() * .18, mass: .22 + random() * .53,
    size: (.053 + random() * .055) * (1.16 - anchor.position.y * .08),
    damping: 1.3 + random() * .9, x: { angle: 0, velocity: 0 }, z: { angle: 0, velocity: 0 },
  }));
  const moved = new Vector3();
  const bottom = new Vector3();
  const hanger = new Object3D();
  const upwards = new Vector3(0, 1, 0);
  const cordDirection = new Vector3();
  const update = (dt: number, uniforms: BendUniforms) => {
    const { seasonTime: { value: t }, seasonWind: { value: wind }, seasonPointer: { value: pointer }, seasonInteraction: { value: interactive } } = uniforms;
    for (const ornament of ornamentStates) {
      const { position, phase, length, mass, damping, x, z, size, index } = ornament;
      bendBranch(position, ornament.root, phase, t, wind, pointer, interactive, moved);
      const impulse = interactive * pointerFalloff(pointer.distanceTo(moved));
      const windVariation = .4 + .6 * Math.sin(t * 1.9 + phase);
      advancePendulum(x, dt, length, mass, wind.x * .18 * windVariation + impulse * (moved.x - pointer.x) * 1.7, damping);
      advancePendulum(z, dt, length, mass, wind.z * .24 + impulse * (moved.z - pointer.z) * 1.7, damping);
      bottom.set(Math.sin(x.angle), -1, Math.sin(z.angle)).normalize().multiplyScalar(length);
      hanger.position.copy(moved).addScaledVector(bottom, .5);
      hanger.quaternion.setFromUnitVectors(upwards, cordDirection.copy(bottom).normalize());
      hanger.scale.set(.0029, length, .0029);
      hanger.updateMatrix();
      wire.setMatrixAt(index, hanger.matrix);
      hanger.position.copy(moved).add(bottom);
      hanger.scale.setScalar(1);
      hanger.updateMatrix();
      ferrules.setMatrixAt(index, hanger.matrix);
      hanger.position.y -= size * .79;
      hanger.rotation.set(z.angle * .5, phase + t * .12, x.angle * .5);
      hanger.scale.setScalar(size);
      hanger.updateMatrix();
      decor[index % kinds.length].setMatrixAt(Math.floor(index / kinds.length), hanger.matrix);
    }
    wire.instanceMatrix.needsUpdate = ferrules.instanceMatrix.needsUpdate = true;
    for (const mesh of decor) mesh.instanceMatrix.needsUpdate = true;
  };
  return { root, update };
}

export function createLights(anchors: Attachment[], size: number, glow: CanvasTexture, stand: boolean, bloom = .35) {
  const group = new Group();
  const key = new Color();
  const bulb = new InstancedMesh(new SphereGeometry(size, 8, 5), new MeshBasicMaterial({ toneMapped: false }), anchors.length);
  bulb.frustumCulled = false;
  group.add(bulb);
  const positions = new BufferAttribute(new Float32Array(anchors.length * 3), 3);
  const intensities = new BufferAttribute(new Float32Array(anchors.length), 1);
  const geometry = new BufferGeometry().setAttribute("position", positions).setAttribute("lightPower", intensities);
  const glowMaterial = new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { lampGlow: { value: glow }, glowSize: { value: (stand ? 27 : 23) * (1 + bloom) }, glowOpacity: { value: bloom * .43 } },
    vertexShader: `
      uniform float glowSize;
      attribute float lightPower;
      varying float intensity;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(glowSize / max(-mv.z * .62, 1.), 1., 48.);
        intensity = lightPower;
      }`,
    fragmentShader: `
      uniform sampler2D lampGlow;
      uniform float glowOpacity;
      varying float intensity;
      void main() {
        float alpha = texture2D(lampGlow, gl_PointCoord).a;
        gl_FragColor = vec4(1., .58, .22, alpha * intensity * glowOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const haloes = new Points(geometry, glowMaterial);
  haloes.frustumCulled = false;
  group.add(haloes);
  const dummy = new Object3D();
  const update = (uniforms: BendUniforms) => {
    const { seasonTime: { value: t }, seasonWind: { value: wind }, seasonPointer: { value: pointer }, seasonInteraction: { value: interaction } } = uniforms;
    for (let i = 0; i < anchors.length; i++) {
      const { position, root, phase } = anchors[i];
      bendBranch(position, root, phase, t, wind, pointer, interaction, dummy.position);
      dummy.updateMatrix();
      bulb.setMatrixAt(i, dummy.matrix);
      const power = .84 + .27 * Math.sin(phase + t * (.59 + i % 9 * .075)) + .13 * Math.cos(t * .41 + phase * 2);
      key.set(i % 5 === 0 ? "#ffc482" : "#ffaf5c").multiplyScalar(.88 + power * .34);
      bulb.setColorAt(i, key);
      positions.setXYZ(i, dummy.position.x, dummy.position.y, dummy.position.z);
      intensities.setX(i, power);
    }
    positions.needsUpdate = intensities.needsUpdate = true;
    bulb.instanceMatrix.needsUpdate = true;
    if (bulb.instanceColor) bulb.instanceColor.needsUpdate = true;
  };
  return { group, update };
}

function ribbonBow(scale: number, material: MeshPhysicalMaterial) {
  const bow = new Group();
  for (const direction of [-1, 1]) {
    const loop = new CubicBezierCurve3(
      new Vector3(), new Vector3(direction * .49, .56, -.06),
      new Vector3(direction * 1.06, .10, .15), new Vector3(direction * .04, 0, .06),
    );
    const petal = new Mesh(new TubeGeometry(loop, 25, .09, 7, false), material);
    petal.scale.set(1, 1, .52);
    bow.add(petal);
    const tail = new CubicBezierCurve3(new Vector3(), new Vector3(direction * .24, -.04, .28), new Vector3(direction * .51, -.15, .46), new Vector3(direction * .46, -.27, .55));
    bow.add(new Mesh(new TubeGeometry(tail, 14, .055, 5, false), material));
  }
  bow.add(new Mesh(new TorusGeometry(.10, .047, 9, 15), material));
  bow.scale.setScalar(scale);
  return bow;
}

export function createGifts(textureSize: number, reflections: number) {
  const boxes = new Group();
  const paper = surfaceTexture(textureSize, 76, "paper");
  const weave = surfaceTexture(textureSize, 655, "ribbon");
  const ribbon = new MeshPhysicalMaterial({ color: "#e4c17a", roughness: .33, metalness: .46, map: weave, sheen: .85, sheenColor: new Color("#e4be67"), envMapIntensity: reflections });
  const designs = [
    { xyz: [-.95, .16, .72], size: [.69, .35, .53], angle: .36, color: "#902a3d" },
    { xyz: [.93, .2, .38], size: [.72, .43, .54], angle: -.37, color: "#1a503a" },
    { xyz: [.56, .25, 1.03], size: [.47, .52, .49], angle: .20, color: "#ae6644" },
  ];
  designs.forEach(({ xyz, size, angle, color }) => {
    const [w, h, d] = size;
    const body = new Group();
    body.position.set(xyz[0], xyz[1], xyz[2]);
    body.rotation.y = angle;
    const wrap = new MeshPhysicalMaterial({ color, roughness: .54, map: paper, bumpMap: paper, bumpScale: .018, clearcoat: .16, envMapIntensity: reflections });
    const box = new Mesh(new RoundedBoxGeometry(w, h, d, 2, .026), wrap);
    box.castShadow = box.receiveShadow = true;
    body.add(box);
    const lid = new Group();
    lid.position.set(0, h / 2, -d / 2);
    const cover = new Mesh(new RoundedBoxGeometry(w + .045, .075, d + .045, 2, .013), wrap);
    cover.castShadow = true;
    cover.position.z = d / 2;
    lid.add(cover);
    const across = new Mesh(new BoxGeometry(w + .048, .078, .068), ribbon);
    const down = new Mesh(new BoxGeometry(.069, .079, d + .048), ribbon);
    across.position.z = down.position.z = d / 2;
    lid.add(across, down);
    body.add(new Mesh(new BoxGeometry(.07, h + .003, d + .004), ribbon));
    body.add(new Mesh(new BoxGeometry(w + .004, h + .005, .065), ribbon));
    const bow = ribbonBow(.25, ribbon);
    bow.position.set(0, .048, d / 2);
    lid.add(bow);
    body.add(lid);
    boxes.add(body);
  });
  return boxes;
}
