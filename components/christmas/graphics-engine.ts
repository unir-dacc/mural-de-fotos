import {
  ACESFilmicToneMapping, AmbientLight, BufferAttribute, BufferGeometry, CanvasTexture, Color,
  DirectionalLight, FogExp2, Group, HemisphereLight, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, OrthographicCamera, PCFSoftShadowMap,
  PerspectiveCamera, Plane, PlaneGeometry, PMREMGenerator, PointLight, Points, PointsMaterial,
  Raycaster, Scene, ShadowMaterial, SRGBColorSpace, Texture, TextureLoader, Vector2, Vector3,
  WebGLRenderer, type Material, type Object3D, type WebGLRenderTarget,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { SSAOPass } from "three/addons/postprocessing/SSAOPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import type { Graphics } from "@/lib/christmas/preferences";
import { advancePendulum, damp, pointerFalloff, seededRandom, windField } from "@/lib/christmas/physics";
import { createGarland, createPine, moveUniforms } from "./vegetation";
import { createGifts, createHeaderDecor, createLights, createTreeDecor, glowTexture, surfaceTexture } from "./decorations";
import { createSnow } from "./snowfall";
import { createAtmosphere } from "./atmosphere";

export type HangingPhoto = { id: string; src: string; title: string };
export type PerformanceSample = {
  fps: number; frameTime: number; p95: number; renderTime: number; calls: number;
  triangles: number; particles: number; geometries: number; textures: number;
  width: number; height: number; dpr: number; renderer: string;
};
type Options = {
  cinema: boolean;
  dark: boolean;
  motion: boolean;
  automatic: boolean;
  graphics: Graphics;
  onGift: () => void;
  onPhoto: (id: string) => void;
  onUnavailable: () => void;
};

function disposeObjects(...roots: Object3D[]) {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  for (const root of roots) root.traverse((object) => {
    const mesh = object as Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    if (mesh.customDepthMaterial) materials.add(mesh.customDepthMaterial);
    if (!mesh.material) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      materials.add(material);
      for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
  textures.forEach((texture) => texture.dispose());
}

function buildEnvironment(renderer: WebGLRenderer, detail: number) {
  const generator = new PMREMGenerator(renderer);
  // An HDR radiance probe baked from lit geometry, without an external HDRI request.
  const room = new RoomEnvironment();
  const target = generator.fromScene(room, detail < 3 ? .12 : .04, .1, 100);
  room.dispose();
  generator.dispose();
  return target;
}

function contactShadow(glow: CanvasTexture, strength: number) {
  const material = new MeshBasicMaterial({ map: glow, color: "#000906", transparent: true, depthWrite: false, opacity: strength * .49 });
  const shadow = new Mesh(new PlaneGeometry(3.6, 2.75), material);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = .006;
  return shadow;
}

function cinemaFloor(graphics: Graphics) {
  const group = new Group();
  const wood = surfaceTexture(graphics.textures, 76, "wood");
  wood.repeat.set(6, 48);
  const boards = new Mesh(new PlaneGeometry(150, 150), new MeshPhysicalMaterial({
    color: "#3c2920", roughness: .8, metalness: .09, map: wood, bumpMap: wood, bumpScale: .05,
    clearcoat: .17, envMapIntensity: graphics.reflections * .48,
  }));
  boards.rotation.x = -Math.PI / 2;
  boards.receiveShadow = true;
  group.add(boards);
  const runner = new Mesh(new PlaneGeometry(5.65, 4.1), new MeshStandardMaterial({
    color: "#56312b", roughness: .93, map: surfaceTexture(graphics.textures, 55, "ribbon"),
  }));
  runner.rotation.x = -Math.PI / 2;
  runner.position.set(.36, .009, .17);
  runner.receiveShadow = true;
  group.add(runner);
  const trim = new Mesh(new PlaneGeometry(5.7, 4.15), new MeshStandardMaterial({ color: "#92724c", roughness: .91 }));
  trim.rotation.x = -Math.PI / 2;
  trim.position.set(.36, .008, .17);
  trim.receiveShadow = true;
  group.add(trim);
  return group;
}

function createBurst(glow: CanvasTexture) {
  const count = 136;
  const random = seededRandom(51);
  const velocities = Array.from({ length: count }, () => new Vector3((random() - .5) * 2.5, 1.3 + random() * 3, (random() - .5) * 2));
  const positions = new BufferAttribute(new Float32Array(count * 3), 3);
  const geometry = new BufferGeometry().setAttribute("position", positions);
  const material = new PointsMaterial({ color: "#ffd29a", size: .085, map: glow, transparent: true, depthWrite: false, toneMapped: false });
  const points = new Points(geometry, material);
  points.visible = false;
  points.frustumCulled = false;
  return {
    points,
    start(origin: Vector3) {
      for (let i = 0; i < count; i++) positions.setXYZ(i, origin.x, origin.y, origin.z);
      material.opacity = 1;
      points.visible = true;
    },
    update(dt: number, elapsed: number, wind: Vector3) {
      if (!points.visible) return;
      material.opacity = Math.max(0, 1 - elapsed / 1.45);
      points.visible = material.opacity > 0;
      for (let i = 0; i < count; i++) {
        positions.setXYZ(i, positions.getX(i) + dt * (velocities[i].x + wind.x * .33),
          positions.getY(i) + dt * (velocities[i].y - elapsed * 3.8),
          positions.getZ(i) + dt * velocities[i].z);
      }
      positions.needsUpdate = true;
    },
  };
}

function createHangingFrame(photo: HangingPhoto, index: number, texture: Texture, aspect: number) {
  const layouts = [[-2.15, 2.55, .4], [-2.24, 1.45, .57], [2.45, 2.69, .05], [2.52, 1.56, .18]];
  const [x, y, z] = layouts[index];
  const group = new Group();
  group.position.set(x, y + .39, z);
  group.userData.postId = photo.id;
  const width = Math.min(1.34, 1.0 * aspect);
  const height = width / aspect;
  const mounted = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ map: texture, toneMapped: false }));
  mounted.position.set(0, -.4, .039);
  const frame = new Mesh(new PlaneGeometry(width + .105, height + .105), new MeshBasicMaterial({
    color: "#bfa476", toneMapped: false,
  }));
  frame.position.y = -.4;
  const cord = new Mesh(new PlaneGeometry(.016, 3.35 - y), new MeshStandardMaterial({ color: "#b69867" }));
  cord.position.set(index % 2 ? .14 : -.10, (3.35 - y) / 2 - .36, -.12);
  group.add(frame, mounted, cord);
  return { group, frame, phase: index * 1.84, pendulum: { angle: 0, velocity: 0 } };
}

function buildEffects(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, graphics: Graphics) {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  if (graphics.occlusion > 0) {
    const ao = new SSAOPass(scene, camera, 1, 1, 16);
    ao.kernelRadius = 7 * graphics.occlusion;
    ao.minDistance = .004;
    ao.maxDistance = .09;
    composer.addPass(ao);
  }
  if (graphics.focus > 0) {
    const dof = new BokehPass(scene, camera, { focus: 8.5, aperture: .0035 * graphics.focus, maxblur: .009 * graphics.focus });
    composer.addPass(dof);
  }
  if (graphics.bloom > 0) {
    composer.addPass(new UnrealBloomPass(new Vector2(1, 1), graphics.bloom, .43, 1.05));
  }
  composer.addPass(new OutputPass());
  return composer;
}

export function createGraphics(canvas: HTMLCanvasElement, options: Options) {
  const { graphics, cinema, dark, motion, automatic } = options;
  const context = canvas.getContext("webgl2", { alpha: !cinema, antialias: graphics.detail > 1, powerPreference: "default" });
  if (!context) throw new Error("WebGL2 unavailable");
  const renderer = new WebGLRenderer({ canvas, context, alpha: !cinema });
  renderer.info.autoReset = false;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = cinema ? .94 : 1.16;
  renderer.setClearColor(cinema ? "#081a14" : "#000000", cinema ? 1 : 0);
  renderer.shadowMap.enabled = graphics.shadows > 0;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new Scene();
  if (cinema) {
    scene.background = new Color("#081a14");
    scene.fog = new FogExp2("#0d201a", .021 + graphics.atmosphere * .035);
  }
  scene.environmentIntensity = graphics.reflections * .53;
  let environment: WebGLRenderTarget | undefined;
  if (graphics.reflections > 0) {
    environment = buildEnvironment(renderer, graphics.detail);
    scene.environment = environment.texture;
  }

  const keyLight = new DirectionalLight("#ffe1b0", cinema ? 2.2 : 3.5);
  keyLight.position.set(2.8, 6.5, 5);
  keyLight.target.position.set(0, 1.7, 0);
  keyLight.castShadow = renderer.shadowMap.enabled;
  keyLight.shadow.mapSize.setScalar(Math.max(256, Math.min(graphics.shadows, renderer.capabilities.maxTextureSize)));
  keyLight.shadow.camera.left = keyLight.shadow.camera.bottom = -4.3;
  keyLight.shadow.camera.right = keyLight.shadow.camera.top = 4.3;
  keyLight.shadow.normalBias = .045;
  keyLight.shadow.bias = -.00025;
  const rim = new PointLight("#94b6ac", cinema ? 27 : 9, 18, 2);
  rim.position.set(-2.6, 3.2, -2.7);
  const fill = new PointLight("#ffba66", cinema ? 6.2 : 2.4, 9, 2);
  fill.position.set(1.7, 1.0, 1.88);
  scene.add(new AmbientLight("#fee3c5", .27), new HemisphereLight("#e7ebd4", "#493224", cinema ? 1.5 : 2.1), keyLight, keyLight.target, rim, fill);

  const camera = cinema ? new PerspectiveCamera(36, 1, .1, 45) : new OrthographicCamera(-1, 1, 2.55, -2.55, .1, 50);
  const tree = createPine(graphics.detail);
  const glow = glowTexture();
  const treeDecor = createTreeDecor(tree.attachmentPoints, graphics.detail, graphics.reflections);
  const treeLights = createLights(tree.lights, .021, glow, true);
  const garland = createGarland(10, cinema ? graphics.detail : Math.min(2, graphics.detail));
  const headerPieces = createHeaderDecor(10, graphics.reflections);
  const headerLights = createLights(garland.bulbs, .015, glow, false);
  garland.group.add(headerPieces.group, headerLights.group);
  tree.model.add(treeDecor.root, treeLights.group);
  const gifts = createGifts(graphics.textures, graphics.reflections);
  const floor = cinema ? cinemaFloor(graphics) : null;
  const ambientShadow = new Mesh(new PlaneGeometry(4.2, 3.7), new ShadowMaterial({ transparent: true, opacity: .40 }));
  ambientShadow.rotation.x = -Math.PI / 2;
  ambientShadow.position.y = .004;
  ambientShadow.receiveShadow = true;
  const stand = new Group();
  stand.add(tree.model, gifts.boxes, contactShadow(glow, .32 + graphics.occlusion * .68));
  if (!cinema && renderer.shadowMap.enabled) stand.add(ambientShadow);
  if (floor) scene.add(floor);
  const snowCount = Math.round(graphics.particles * (cinema ? 1 : .55));
  const snow = createSnow(snowCount, !cinema && !dark);
  const atmosphere = cinema && graphics.atmosphere > 0 ? createAtmosphere(graphics.atmosphere) : null;
  if (atmosphere) scene.add(atmosphere.veil);
  const burst = createBurst(glow);
  scene.add(stand, garland.group, snow.points, burst.points);

  const composer = cinema && camera instanceof PerspectiveCamera &&
    (graphics.bloom > 0 || graphics.occlusion > 0 || graphics.focus > 0)
    ? buildEffects(renderer, scene, camera, graphics) : null;
  const photoGroup = new Group();
  scene.add(photoGroup);
  const photoFrames: ReturnType<typeof createHangingFrame>[] = [];
  let photoGeneration = 0;
  let disposed = false;
  let livePhotos: HangingPhoto[] = [];
  function setPhotos(photos: HangingPhoto[]) {
    if (!cinema || photos === livePhotos) return;
    livePhotos = photos;
    const generation = ++photoGeneration;
    for (const { group } of photoFrames) {
      group.removeFromParent();
      disposeObjects(group);
    }
    photoFrames.length = 0;
    const loader = new TextureLoader();
    for (const [index, photo] of photos.slice(0, 4).entries()) {
      loader.load(photo.src, (texture) => {
        if (disposed || generation !== photoGeneration) {
          texture.dispose();
          return;
        }
        texture.colorSpace = SRGBColorSpace;
        const { width, height } = texture.image;
        if (width <= 0 || height <= 0) {
          texture.dispose();
          return;
        }
        const mounted = createHangingFrame(photo, index, texture, width / height);
        photoFrames.push(mounted);
        photoGroup.add(mounted.group);
        requestFrame();
      }, undefined, () => {});
    }
    requestFrame();
  }

  let animation = 0;
  let previousTimestamp = 0;
  let time = 0;
  let burstStart = -10;
  let opened = -1;
  let limitedDpr = 1;
  let width = 1;
  let height = 1;
  let dpr = 1;
  let lastSample = 0;
  let nextAdaptiveCheck = performance.now() + 1500;
  let lastShadow = -1;
  let visible = true;
  let paused = false;
  let contextLost = false;
  let listener: ((sample: PerformanceSample) => void) | undefined;
  const frameTimes: number[] = [];
  const pointerNdc = new Vector2();
  const pointerTarget = new Vector3(100, 100, 100);
  const pointerWorld = new Vector3(100, 100, 100);
  const inactivePointer = new Vector3(100, 100, 100);
  const cameraPosition = new Vector3();
  const cameraAim = new Vector3();
  const wind = new Vector3();
  const pointerPlane = new Plane(new Vector3(0, 0, 1), -.58);
  const ray = new Raycaster();
  const world = new Vector3();
  const drawingBuffer = new Vector2();
  let pointerStrength = 0;
  let pointerInside = false;
  const rendererName = context.getExtension("WEBGL_debug_renderer_info");
  const rendererLabel = String(context.getParameter(rendererName ? rendererName.UNMASKED_RENDERER_WEBGL : context.RENDERER));

  function resize() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    const aspect = width / height;
    const baseDpr = Math.min(graphics.dpr, window.devicePixelRatio || 1) * graphics.resolution;
    dpr = Math.min(baseDpr * limitedDpr, renderer.capabilities.maxTextureSize / Math.max(width, height));
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    composer?.setPixelRatio(dpr);
    composer?.setSize(width, height);
    if (camera instanceof PerspectiveCamera) {
      camera.aspect = aspect;
      const portrait = aspect < .95;
      camera.fov = portrait ? 51 : 36;
      cameraPosition.set(portrait ? .13 : .76, portrait ? 2.55 : 2.48, portrait ? 10.2 : 8.38);
      cameraAim.set(portrait ? .1 : .36, 2.13, 0);
      stand.position.set(portrait ? 0 : .43, 0, 0);
      garland.group.scale.setScalar(1);
      garland.group.position.set(.35, 4.68, -.8);
      photoGroup.visible = aspect > .75;
    } else {
      camera.left = -2.55 * aspect;
      camera.right = 2.55 * aspect;
      cameraPosition.set(0, .22, 9);
      cameraAim.set(0, .22, 0);
      const gutter = Math.max(0, (width - 1540) / 2);
      const worldGutter = gutter * 5.1 / height;
      stand.visible = width >= 1680;
      stand.scale.setScalar(Math.min(.75, Math.max(.19, worldGutter / 3.4)));
      stand.position.set(camera.right - worldGutter * .51, -2.13, 0);
      garland.group.scale.setScalar(camera.right * 2 / 10);
      garland.group.position.set(0, 2.55 + .22 - .019 * garland.group.scale.y, 1);
      snow.points.visible = width > 1000;
    }
    pointerPlane.constant = cinema ? -.58 : -.56 * stand.scale.x;
    camera.position.copy(cameraPosition);
    camera.lookAt(cameraAim);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    snow.uniforms.uScale.value = dpr;
    requestFrame();
  }

  function updatePointer(event: PointerEvent) {
    const bounds = canvas.getBoundingClientRect();
    pointerNdc.set((event.clientX - bounds.left) / bounds.width * 2 - 1, 1 - (event.clientY - bounds.top) / bounds.height * 2);
    pointerInside = Math.abs(pointerNdc.x) <= 1 && Math.abs(pointerNdc.y) <= 1;
    if (cinema && event.pointerType !== "touch") {
      ray.setFromCamera(pointerNdc, camera);
      const hits = ray.intersectObjects([...gifts.contacts, ...photoFrames.map(({ frame }) => frame)]);
      canvas.style.cursor = hits.length ? "pointer" : "default";
    }
    if (motion) requestFrame();
  }

  function leavePointer() { pointerInside = false; }

  function setGift(index: number) {
    if (!cinema) return;
    opened = index >= 0 && index < gifts.lids.length ? index : -1;
    if (opened >= 0) {
      burstStart = time;
      if (motion) burst.start(gifts.lids[opened].getWorldPosition(world));
      options.onGift();
    }
    requestFrame();
  }

  function click(event: PointerEvent) {
    if (!cinema || event.button !== 0) return;
    updatePointer(event);
    ray.setFromCamera(pointerNdc, camera);
    const hits = ray.intersectObjects([...gifts.contacts, ...photoFrames.map(({ frame }) => frame)]);
    if (event.pointerType === "touch") leavePointer();
    if (!hits.length) return;
    const object = hits[0].object;
    const postId = object.parent?.userData.postId;
    if (postId) options.onPhoto(postId);
    else {
      const index = Math.floor(gifts.contacts.indexOf(object as Mesh) / 2);
      if (index >= 0) setGift(index);
    }
  }

  function frame(timestamp: number) {
    animation = 0;
    if (disposed || contextLost || paused || !visible || document.hidden) return;
    const hasInterval = previousTimestamp > 0;
    const rawMs = hasInterval ? timestamp - previousTimestamp : 16.67;
    previousTimestamp = timestamp;
    const dt = motion ? Math.min(rawMs * .001, .05) : 0;
    time += dt;
    wind.fromArray(windField(time, graphics.wind, graphics.turbulence));
    if (pointerInside && motion) {
      ray.setFromCamera(pointerNdc, camera);
      ray.ray.intersectPlane(pointerPlane, pointerTarget);
      if (pointerStrength < .02) pointerWorld.copy(pointerTarget);
    }
    pointerWorld.lerp(pointerTarget, 1 - Math.exp(-dt * 15));
    pointerStrength = damp(pointerStrength, pointerInside && motion ? graphics.interaction : 0, 8, dt);

    const parallax = pointerInside ? graphics.camera * .26 : 0;
    const amplitude = cinema ? 1 : .21;
    const scroll = cinema ? 0 : Math.min(1, window.scrollY / 1350) * graphics.camera * .15;
    camera.position.x = damp(camera.position.x, cameraPosition.x + pointerNdc.x * parallax * amplitude, 2.2, dt);
    camera.position.y = damp(camera.position.y, cameraPosition.y + pointerNdc.y * parallax * .32 + scroll, 2.2, dt);
    camera.lookAt(cameraAim);
    camera.updateMatrixWorld();
    scene.updateMatrixWorld();
    const forcePointer = pointerStrength > .005 ? pointerWorld : inactivePointer;
    moveUniforms(tree.uniforms, tree.model, time, wind, forcePointer, pointerStrength);
    moveUniforms(garland.uniforms, garland.group, time, wind, forcePointer, pointerStrength);
    treeDecor.update(dt, tree.uniforms);
    treeLights.update(tree.uniforms);
    headerLights.update(garland.uniforms);
    for (const { knot, sphere } of headerPieces.knots) {
      const phase = knot.position.x * 2.1;
      knot.rotation.z = Math.sin(time * 1.35 + phase) * .037 * graphics.wind;
      sphere.rotation.x = Math.sin(time * 1.57 + phase) * .087 * graphics.wind;
    }
    gifts.lids.forEach((lid, index) => {
      const target = index === opened ? -1.48 : 0;
      lid.rotation.x = motion ? damp(lid.rotation.x, target, 5.1, dt) : target;
      gifts.bows[index].rotation.y = Math.sin(time * 1.7 + index * 2) * graphics.wind * .022;
    });
    snow.uniforms.uTime.value = time;
    snow.uniforms.uWind.value.copy(wind);
    snow.uniforms.uPointer.value.copy(forcePointer);
    snow.uniforms.uInteraction.value = pointerStrength;
    snow.uniforms.uTurbulence.value = graphics.turbulence;
    burst.update(dt, time - burstStart, wind);
    if (atmosphere) {
      atmosphere.uniforms.time.value = time;
      atmosphere.uniforms.wind.value.copy(wind);
    }
    for (const { group, phase, pendulum } of photoFrames) {
      const distance = group.getWorldPosition(world).distanceTo(forcePointer);
      advancePendulum(pendulum, dt, .46, .55, wind.x * .22 * Math.cos(time * 1.57 + phase) +
        pointerStrength * pointerFalloff(distance) * .5, 2.1);
      group.rotation.z = pendulum.angle;
      group.rotation.y = Math.sin(phase + time * .78) * .11;
    }

    if (renderer.shadowMap.enabled && time - lastShadow >= 1 / 30) {
      renderer.shadowMap.needsUpdate = true;
      lastShadow = time;
    }
    renderer.info.reset();
    const renderStart = performance.now();
    if (composer) composer.render(dt);
    else renderer.render(scene, camera);
    const renderTime = performance.now() - renderStart;
    if (hasInterval && (automatic || listener)) {
      frameTimes.push(rawMs);
      if (frameTimes.length > 120) frameTimes.shift();
    }
    if (automatic && motion && timestamp >= nextAdaptiveCheck && frameTimes.length >= 8) {
      nextAdaptiveCheck = timestamp + 2200;
      const mean = frameTimes.reduce((sum, sample) => sum + sample, 0) / frameTimes.length;
      const next = mean > 24 ? Math.max(.6, limitedDpr - .10) : mean < 17.2 ? Math.min(1, limitedDpr + .05) : limitedDpr;
      if (next !== limitedDpr) {
        limitedDpr = next;
        resize();
      }
    }
    if (listener && (timestamp - lastSample > 550 || !motion)) {
      lastSample = timestamp;
      const mean = frameTimes.length ? frameTimes.reduce((sum, sample) => sum + sample, 0) / frameTimes.length : 0;
      const sorted = frameTimes.slice().sort((a, b) => a - b);
      renderer.getDrawingBufferSize(drawingBuffer);
      listener({
        fps: motion && mean ? 1000 / mean : 0, frameTime: motion ? mean : 0,
        p95: motion ? (sorted[Math.floor((sorted.length - 1) * .95)] ?? 0) : 0,
        renderTime, calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        particles: (snow.points.visible ? snowCount : 0) + (burst.points.visible ? burst.points.geometry.attributes.position.count : 0),
        geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
        width: drawingBuffer.x, height: drawingBuffer.y, dpr, renderer: rendererLabel,
      });
    }
    if (motion) requestFrame();
  }

  function requestFrame() {
    if (!animation && !paused && visible && !document.hidden && !contextLost && !disposed) animation = requestAnimationFrame(frame);
  }

  function pause() {
    if (animation) cancelAnimationFrame(animation);
    animation = previousTimestamp = 0;
  }

  function visibility() {
    if (document.hidden) pause();
    else requestFrame();
  }

  function loseContext(event: Event) {
    event.preventDefault();
    contextLost = true;
    pause();
    options.onUnavailable();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) requestFrame();
    else pause();
  });
  intersection.observe(canvas);
  const pointerSurface = cinema ? canvas : window;
  pointerSurface.addEventListener("pointermove", updatePointer as EventListener, { passive: true });
  pointerSurface.addEventListener("pointerleave", leavePointer);
  window.addEventListener("blur", leavePointer);
  document.addEventListener("visibilitychange", visibility);
  canvas.addEventListener("pointerup", click);
  canvas.addEventListener("webglcontextlost", loseContext);
  resize();

  return {
    setPhotos,
    setGift,
    setPaused(value: boolean) {
      paused = value;
      if (paused) pause();
      else requestFrame();
    },
    setMonitor(callback?: (sample: PerformanceSample) => void) {
      listener = callback;
      requestFrame();
    },
    dispose() {
      disposed = true;
      pause();
      resizeObserver.disconnect();
      intersection.disconnect();
      pointerSurface.removeEventListener("pointermove", updatePointer as EventListener);
      pointerSurface.removeEventListener("pointerleave", leavePointer);
      window.removeEventListener("blur", leavePointer);
      document.removeEventListener("visibilitychange", visibility);
      canvas.removeEventListener("pointerup", click);
      canvas.removeEventListener("webglcontextlost", loseContext);
      for (const pass of composer?.passes ?? []) pass.dispose();
      composer?.dispose();
      environment?.dispose();
      glow.dispose();
      keyLight.shadow.dispose();
      disposeObjects(scene, ambientShadow);
      renderer.dispose();
      if (!contextLost) renderer.forceContextLoss();
    },
  };
}
