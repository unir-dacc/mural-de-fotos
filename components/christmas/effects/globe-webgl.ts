import * as THREE from "three";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import { createGlobeSnow } from "@/lib/christmas/globe-physics";
import { seededRandom } from "@/lib/christmas/physics";
import { disposeObjects } from "../dispose-graphics";

export function createGlobeRenderer(canvas: HTMLCanvasElement, context: WebGL2RenderingContext, detail: number, hdr: string, failed: () => void) {
  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.24;
  renderer.transmissionResolutionScale = .6;
  renderer.debug.onShaderError = failed;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1.28, 1.28, 1.18, -1.38, .1, 20);
  camera.position.set(0, .55, 6);
  camera.lookAt(0, -.03, 0);
  const studio = detail > 2 ? studioTexture() : null;
  const pmrem = detail > 2 ? new THREE.PMREMGenerator(renderer) : null;
  scene.environment = studio;
  scene.environmentIntensity = .95;
  const controller = new AbortController();
  let hdrMap: THREE.WebGLRenderTarget | undefined;
  if (pmrem) {
    fetch(hdr, { signal: controller.signal }).then((response) => {
      if (!response.ok) throw new Error("Globe studio unavailable");
      return response.arrayBuffer();
    }).then((bytes) => {
      if (controller.signal.aborted) return;
      const data = new RGBELoader().parse(bytes);
      const source = new THREE.DataTexture(data.data, data.width, data.height, THREE.RGBAFormat, data.type);
      source.mapping = THREE.EquirectangularReflectionMapping;
      source.needsUpdate = true;
      try {
        hdrMap = pmrem.fromEquirectangular(source);
        scene.environment = hdrMap.texture;
      } finally {
        source.dispose();
      }
    }).catch(() => { /* The procedural studio remains available. */ });
  }
  const light = new THREE.DirectionalLight("#ffd49e", 3);
  light.position.set(-3, 4, 4);
  const rim = new THREE.DirectionalLight("#d5eeff", 1.45);
  rim.position.set(3, 2, -3);
  scene.add(light, rim, new THREE.HemisphereLight("#e4f3fb", "#a97754", 1.45));

  const group = new THREE.Group();
  scene.add(group);
  function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    group.add(object);
    return object;
  }
  const material = (options: THREE.MeshStandardMaterialParameters) => detail > 2
    ? new THREE.MeshStandardMaterial(options)
    : new THREE.MeshPhongMaterial({
      color: options.color ?? "#ffffff", emissive: options.emissive ?? "#000000",
      emissiveIntensity: options.emissiveIntensity ?? 1,
      shininess: 8 + (1 - (options.roughness ?? 1)) * 75,
      specular: (options.metalness ?? 0) > .4 ? "#ebbe80" : "#b8aeae",
    });
  const brass = material({ color: "#c8964e", metalness: .88, roughness: .24 });
  const enamel = material({ color: "#203a32", roughness: .32, metalness: .36 });
  const profile = [[.53,-1.09],[.64,-1.09],[.71,-1.06],[.73,-1.02],[.73,-.99],
    [.69,-.96],[.66,-.88],[.68,-.83],[.73,-.80],[.72,-.76],[.68,-.73],[.52,-.73]];
  mesh(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 48), enamel, 0, 0, 0);
  for (const [y, radius, thickness] of [[-1.04, .719, .014], [-.995, .722, .009], [-.79, .721, .015], [-.823, .69, .008]]) {
    const band = mesh(new THREE.TorusGeometry(radius, thickness, 8, 64), brass, 0, y, 0);
    band.rotation.x = Math.PI / 2;
  }
  const snowbank = mesh(new THREE.SphereGeometry(.68, 36, 16), material({
    color: "#e6f0f2", roughness: .9,
  }), 0, -.76, 0);
  snowbank.scale.y = .19;

  const seed = seededRandom(93);
  const fir = new THREE.Group();
  fir.position.set(-.23, -.66, -.18);
  group.add(fir);
  const branchCount = detail > 2 ? 230 : 138;
  const foliage = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 5),
    material({ roughness: .85, emissive: "#133e2c", emissiveIntensity: .2 }), branchCount);
  const object = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const direction = new THREE.Vector3();
  const color = new THREE.Color();
  for (let i = 0; i < branchCount; i++) {
    const height = Math.pow(seed(), .85);
    const angle = i * 2.39996;
    const reach = (.42 * (1 - height) + .03) * (.42 + seed() * .58);
    object.position.set(Math.cos(angle) * reach * .55, .05 + height * .99, Math.sin(angle) * reach * .55);
    direction.set(Math.cos(angle) * .87, .18 + height * .53, Math.sin(angle) * .87).normalize();
    object.quaternion.setFromUnitVectors(up, direction);
    object.scale.set(.038 + seed() * .035, reach * 1.3 + .09, .038 + seed() * .033);
    object.updateMatrix();
    foliage.setMatrixAt(i, object.matrix);
    foliage.setColorAt(i, color.setHSL(.37 + seed() * .09, .38 + seed() * .22, .16 + seed() * .22));
  }
  fir.add(foliage);
  const bulbGeometry = new THREE.SphereGeometry(.022, 8, 6);
  const bulbs = new THREE.InstancedMesh(bulbGeometry,
    material({ color: "#ffd082", emissive: "#ffad51", emissiveIntensity: 2 }), 23);
  for (let i = 0; i < bulbs.count; i++) {
    const height = (i + 1) / 26;
    const radius = .39 * (1 - height) + .025;
    const angle = i * 1.61;
    object.position.set(Math.cos(angle) * radius, .08 + height, Math.sin(angle) * radius);
    object.rotation.set(0, 0, 0);
    object.scale.setScalar(1);
    object.updateMatrix();
    bulbs.setMatrixAt(i, object.matrix);
  }
  fir.add(bulbs);
  // Small halos add glow only around the tree lights.
  const halos = new THREE.BufferGeometry().setFromPoints(Array.from({ length: bulbs.count }, (_, i) => {
    const matrix = new THREE.Matrix4();
    bulbs.getMatrixAt(i, matrix);
    return new THREE.Vector3().setFromMatrixPosition(matrix);
  }));
  fir.add(new THREE.Points(halos, particleMaterial(1.8, true)));

  const shape = new THREE.Shape();
  shape.moveTo(0, -.24);
  shape.bezierCurveTo(-.10, -.14, -.35, .04, -.30, .20);
  shape.bezierCurveTo(-.26, .35, -.09, .35, 0, .23);
  shape.bezierCurveTo(.09, .35, .26, .35, .30, .20);
  shape.bezierCurveTo(.35, .04, .10, -.14, 0, -.24);
  const heart = mesh(new THREE.ExtrudeGeometry(shape, {
    depth: .075, bevelEnabled: true, bevelThickness: .047, bevelSize: .048,
    bevelSegments: detail > 2 ? 5 : 3, curveSegments: 20,
  }), detail > 2 ? new THREE.MeshPhysicalMaterial({
    color: "#bb163d", metalness: .32, roughness: .23, clearcoat: 1, clearcoatRoughness: .13,
    emissive: "#5d0718", emissiveIntensity: .22,
  }) : material({ color: "#bb163d", roughness: .22, emissive: "#3e0714" }), .29, -.16, .42);

  const shell = new THREE.SphereGeometry(1, detail > 2 ? 64 : 40, 32);
  if (detail > 2) {
    const glass = mesh(shell, new THREE.MeshPhysicalMaterial({
      color: "#eff9ff", transmission: .94, thickness: .13, ior: 1.43,
      roughness: .09, transparent: true, opacity: .32, depthWrite: false, envMapIntensity: 1.05,
    }), 0, 0, 0);
    glass.renderOrder = 1;
  }
  const reflection = mesh(shell, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      varying vec3 eyeNormal;
      varying vec3 eyeDirection;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.);
        eyeNormal = normalize(normalMatrix * normal);
        eyeDirection = normalize(-eye.xyz);
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      varying vec3 eyeNormal;
      varying vec3 eyeDirection;
      void main() {
        vec3 n = normalize(eyeNormal);
        float rim = pow(1. - max(0., dot(n, normalize(eyeDirection))), 3.1);
        float softbox = pow(max(0., dot(n, normalize(vec3(-.57,.66,.53)))), 45.);
        float fill = pow(max(0., dot(n, normalize(vec3(.72,.31,.45)))), 65.);
        gl_FragColor = vec4(mix(vec3(.65,.83,.94),vec3(1.,.87,.65), softbox),
          clamp(rim*.66 + softbox*.57 + fill*.24, 0., .8));
      }`,
  }), 0, 0, 0);
  reflection.renderOrder = 4;

  const count = Math.min(390, 88 + detail * 57);
  let snow = createGlobeSnow(count);
  const positions = new THREE.BufferAttribute(snow.positions, 3).setUsage(THREE.DynamicDrawUsage);
  const flakes = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", positions), particleMaterial(2.6));
  flakes.frustumCulled = false;
  flakes.renderOrder = 2;
  const sparks = new THREE.Points(new THREE.BufferGeometry().setAttribute("position",
    new THREE.BufferAttribute(new Float32Array(20 * 3), 3)), particleMaterial(4, true));
  sparks.frustumCulled = false;
  sparks.renderOrder = 5;
  group.add(flakes, sparks);

  const lost = (event: Event) => { event.preventDefault(); failed(); };
  canvas.addEventListener("webglcontextlost", lost);

  return {
    reset() {
      snow = createGlobeSnow(count);
      positions.array = snow.positions;
      positions.needsUpdate = true;
    },
    draw(elapsed: number, delta: number, size: number) {
      const dpr = Math.min(devicePixelRatio || 1, detail > 3 ? 2 : 1.5);
      if (canvas.width !== Math.floor(size * dpr)) {
        renderer.setPixelRatio(dpr);
        renderer.setSize(size, size, false);
      }
      snow.step(delta, elapsed);
      positions.needsUpdate = true;
      heart.scale.setScalar(THREE.MathUtils.smoothstep(elapsed, .08, .43) * (1 + Math.sin(elapsed * 7) * .045));
      heart.rotation.y = -.45 + Math.sin(elapsed * 2.8) * .48;
      heart.position.y = -.26 + Math.min(.17, elapsed * .28) + Math.sin(elapsed * 4) * .025;
      group.rotation.y = Math.sin(elapsed * 3.2) * .12 * Math.exp(-elapsed * 1.8);
      const points = sparks.geometry.getAttribute("position");
      for (let i = 0; i < points.count; i++) {
        const angle = i * 2.39996 + elapsed * .57;
        const distance = .52 + elapsed * (.17 + i % 4 * .095);
        points.setXYZ(i, Math.cos(angle) * distance, Math.sin(angle) * distance, .97);
      }
      points.needsUpdate = true;
      sparks.material.uniforms.alpha.value = Math.sin(Math.min(1, elapsed / 2) * Math.PI) * .8;
      for (const material of [flakes.material, sparks.material]) {
        material.uniforms.dpr.value = size * dpr / 225;
      }
      renderer.render(scene, camera);
    },
    dispose() {
      controller.abort();
      canvas.removeEventListener("webglcontextlost", lost);
      foliage.dispose();
      bulbs.dispose();
      disposeObjects(scene);
      studio?.dispose();
      hdrMap?.dispose();
      pmrem?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

function studioTexture() {
  const width = 64, height = 32;
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const key = Math.exp(-(((x - 13) / 5)**2 + ((y - 11) / 4)**2));
      const fill = Math.exp(-(((x - 46) / 7)**2 + ((y - 12) / 5)**2));
      const offset = (y * width + x) * 4;
      pixels[offset] = 35 + key * 219 + fill * 88;
      pixels[offset + 1] = 42 + key * 167 + fill * 116;
      pixels[offset + 2] = 48 + key * 119 + fill * 149;
      pixels[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(pixels, width, height);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.needsUpdate = true;
  return texture;
}

function particleMaterial(size: number, gold = false) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: gold ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      size: { value: size }, dpr: { value: 1 }, alpha: { value: gold ? .65 : .86 },
      tint: { value: new THREE.Color(gold ? "#ffc675" : "#f2faff") },
    },
    vertexShader: `
      uniform float size, dpr;
      varying float depth;
      void main() {
        depth = clamp((position.z + 1.) * .5, 0., 1.);
        float shade = fract(sin(float(gl_VertexID) * 97.43) * 3973.);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        gl_PointSize = max(1., size * dpr * (.5 + .65 * depth + .55 * shade));
      }`,
    fragmentShader: `
      uniform vec3 tint;
      uniform float alpha;
      varying float depth;
      void main() {
        float r = length(gl_PointCoord - .5) * 2.;
        gl_FragColor = vec4(tint, pow(max(0., 1. - r), 1.35) * alpha * (.45 + depth*.55));
        #include <colorspace_fragment>
      }`,
  });
}
