import { frameMetrics, tuning } from "@/lib/christmas/adaptive-quality";
import {
  ACESFilmicToneMapping, AmbientLight, DirectionalLight, DoubleSide, Group, HemisphereLight, Mesh, MeshBasicMaterial,
  MeshDepthMaterial, MeshStandardMaterial, OrthographicCamera, PCFSoftShadowMap, Plane, PlaneGeometry, Scene,
  RGBADepthPacking, Raycaster, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, type CanvasTexture,
} from "three";
import type { Graphics } from "@/lib/christmas/preferences";
import { damp, windField } from "@/lib/christmas/physics";
import { bendMaterial, bendUniforms, moveUniforms } from "./vegetation";
import { createGifts, createLights, createTreeDecor, glowTexture } from "./decorations";
import { snowfallCount } from "@/lib/christmas/snow-layers";
import { createSnow } from "./snowfall";
import { disposeObjects } from "./dispose-graphics";
import type { TreeAssets } from "./asset-loader";

export type GraphicsFailure = "webgl2" | "renderer" | "shader" | "context";

export type PerformanceSample = {
  fps: number; frameTime: number; p95: number; renderTime: number; calls: number;
  triangles: number; particles: number; geometries: number; textures: number;
  width: number; height: number; dpr: number; renderer: string;
};
type Options = {
  context: WebGL2RenderingContext;
  tree?: TreeAssets;
  dark: boolean;
  motion: boolean;
  debugShaders: boolean;
  graphics: Graphics;
  onUnavailable: (reason: GraphicsFailure) => void;
  onReady: () => void;
};

function contactShadow(glow: CanvasTexture, strength: number) {
  const material = new MeshBasicMaterial({ map: glow, color: "#000906", transparent: true, depthWrite: false, opacity: strength * .49 });
  const shadow = new Mesh(new PlaneGeometry(3.6, 2.75), material);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = .006;
  return shadow;
}

export function createGraphics(canvas: HTMLCanvasElement, options: Options) {
  const { graphics, tree, dark, motion, debugShaders } = options;
  const { context } = options;
  const renderer = new WebGLRenderer({ canvas, context, alpha: true });
  let shaderFailed = false;
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    if (debugShaders) console.debug("Christmas GLSL", gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment));
    shaderFailed = true;
    options.onUnavailable("shader");
  };
  renderer.info.autoReset = false;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = dark ? 1.2 : 1.02;
  renderer.setClearColor("#000000", 0);
  renderer.shadowMap.enabled = !!tree && graphics.shadows > 0;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new Scene();
  scene.environment = tree?.environment ?? null;
  scene.environmentIntensity = graphics.reflections;
  const key = new DirectionalLight("#ffb772", 2.7);
  key.position.set(3, 5.8, 5);
  key.castShadow = renderer.shadowMap.enabled;
  key.shadow.mapSize.setScalar(Math.min(graphics.shadows || 512, renderer.capabilities.maxTextureSize));
  key.shadow.camera.left = key.shadow.camera.bottom = -2;
  key.shadow.camera.right = key.shadow.camera.top = 2;
  key.shadow.normalBias = .028;
  key.shadow.bias = -.0002;
  scene.add(new AmbientLight("#ffdeba", .55), new HemisphereLight("#d7ebd8", "#9e7e61", 2.0), key, key.target);
  const camera = new OrthographicCamera(-1, 1, 2.55, -2.55, .1, 40);
  const stand = new Group();
  const uniforms = bendUniforms();
  const glow = glowTexture();
  const treeDecor = tree && createTreeDecor(tree.ornaments, graphics.detail, graphics.reflections);
  const bulbs = tree && createLights(tree.lights.filter((_, i) => i % (graphics.detail > 3 ? 1 : 2) === 0), .0135, glow, true, graphics.bloom);
  if (tree && treeDecor && bulbs) {
    const depth = bendMaterial(new MeshDepthMaterial({ depthPacking: RGBADepthPacking }), uniforms);
    const cutoutDepth = tree.sprig && bendMaterial(new MeshDepthMaterial({
      depthPacking: RGBADepthPacking, map: tree.sprig, alphaTest: .32, side: DoubleSide,
    }), uniforms);
    tree.model.traverse((object) => {
      if (!(object instanceof Mesh) || !(object.material instanceof MeshStandardMaterial)) return;
      bendMaterial(object.material, uniforms);
      object.customDepthMaterial = depth;
      object.castShadow = true;
      object.receiveShadow = true;
      if (object.name === "Needle_cards" && tree.sprig && cutoutDepth) {
        object.material.map = tree.sprig;
        object.material.alphaTest = .32;
        object.material.side = DoubleSide;
        object.material.emissiveMap = tree.sprig;
        object.material.emissive.setRGB(.24, .29, .20);
        object.customDepthMaterial = cutoutDepth;
      } else if (object.name === "Bark") {
        object.material.normalMap = tree.normal ?? null;
        object.material.aoMap = tree.occlusion ?? null;
        object.material.aoMapIntensity = graphics.occlusion;
      } else if (object.material.vertexColors) {
        object.material.emissive.setRGB(.010, .036, .016);
      }
    });
    stand.add(tree.model, treeDecor.root, bulbs.group, createGifts(graphics.textures, graphics.reflections),
      contactShadow(glow, dark ? .79 : .64));
    scene.add(stand);
  }
  const snowCount = snowfallCount(graphics.particles);
  const snow = createSnow(canvas, snowCount, !dark, requestFrame);
  snow.uniforms.uAtmosphere.value = graphics.atmosphere;
  scene.add(snow.points);

  let disposed = false;
  let firstFrame = true;
  let animation = 0;
  let previousTimestamp = 0;
  let time = 0;
  let width = 1;
  let height = 1;
  let dpr = 1;
  let lastSample = 0;
  let sampleTime = 0;
  let warmupUntil = 0;
  let renderTotal = 0;
  let lastShadow = -1;
  let visible = true;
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
  const drawingBuffer = new Vector2();
  let pointerStrength = 0;
  let pointerInside = false;
  const rendererName = context.getExtension("WEBGL_debug_renderer_info");
  const rendererLabel = String(context.getParameter(rendererName ? rendererName.UNMASKED_RENDERER_WEBGL : context.RENDERER));

  const bufferLimit = Math.min(renderer.capabilities.maxTextureSize, context.getParameter(context.MAX_RENDERBUFFER_SIZE));

  function resize() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    const aspect = width / height;
    const baseDpr = Math.min(graphics.dpr, window.devicePixelRatio || 1) * graphics.resolution;
    dpr = Math.min(baseDpr, bufferLimit / Math.max(width, height));
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.left = -2.55 * aspect;
    camera.right = 2.55 * aspect;
    cameraPosition.set(0, .22, 9);
    cameraAim.set(0, .22, 0);
    const worldGutter = Math.max(0, (width - 1536) / 2) * 5.1 / height;
    stand.scale.setScalar(Math.min(.89, worldGutter / 3.6));
    stand.position.set(camera.right - worldGutter * .50, -2.24, 0);
    key.target.position.copy(stand.position).add(new Vector3(0, stand.scale.x*1.8, 0));
    key.position.copy(key.target.position).add(new Vector3(-2.5, 3.5, 5));
    pointerPlane.constant = -.33 * stand.scale.x;
    camera.position.copy(cameraPosition);
    camera.lookAt(cameraAim);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    snow.uniforms.uScale.value = dpr;
    snow.uniforms.uSize.value.set(width, height);
    renderer.getDrawingBufferSize(snow.uniforms.uBuffer.value);
    requestFrame();
  }

  function updatePointer(event: PointerEvent) {
    const bounds = canvas.getBoundingClientRect();
    pointerNdc.set((event.clientX - bounds.left) / bounds.width * 2 - 1, 1 - (event.clientY - bounds.top) / bounds.height * 2);
    pointerInside = Math.abs(pointerNdc.x) <= 1 && Math.abs(pointerNdc.y) <= 1;
    if (motion) requestFrame();
  }

  function leavePointer() { pointerInside = false; }

  function frame(timestamp: number) {
    animation = 0;
    if (disposed || contextLost || !visible || document.hidden) return;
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
    const amplitude = .21;
    const scroll = Math.min(1, window.scrollY / 1350) * graphics.camera * .15;
    camera.position.x = damp(camera.position.x, cameraPosition.x + pointerNdc.x * parallax * amplitude, 2.2, dt);
    camera.position.y = damp(camera.position.y, cameraPosition.y + pointerNdc.y * parallax * .32 + scroll, 2.2, dt);
    camera.lookAt(cameraAim);
    camera.updateMatrixWorld();
    scene.updateMatrixWorld();
    const forcePointer = pointerStrength > .005 ? pointerWorld : inactivePointer;
    if (tree && treeDecor && bulbs) {
      moveUniforms(uniforms, stand, time, wind, forcePointer, pointerStrength);
      treeDecor.update(dt, uniforms);
      bulbs.update(uniforms);
    }
    snow.uniforms.uTime.value = time;
    snow.uniforms.uWind.value.lerp(wind, 1 - Math.exp(-dt * 3.2));
    snow.uniforms.uCursor.value.set((pointerNdc.x + 1) * width / 2, (1 - pointerNdc.y) * height / 2);
    snow.uniforms.uParallax.value.set(camera.position.x - cameraPosition.x, camera.position.y - cameraPosition.y).multiplyScalar(6);
    snow.uniforms.uInteraction.value = pointerStrength;
    snow.uniforms.uTurbulence.value = graphics.turbulence;
    if (renderer.shadowMap.enabled && time - lastShadow >= 1 / 30) {
      renderer.shadowMap.needsUpdate = true;
      lastShadow = time;
    }
    renderer.info.reset();
    const renderStart = performance.now();
    try {
      renderer.render(scene, camera);
    } catch {
      options.onUnavailable("renderer");
      return;
    }
    if (shaderFailed) return;
    if (firstFrame) {
      firstFrame = false;
      options.onReady();
    }
    const renderTime = performance.now() - renderStart;
    if (!warmupUntil) warmupUntil = timestamp + tuning.warmupMs;
    if (listener && hasInterval && timestamp >= warmupUntil) {
      frameTimes.push(rawMs);
      sampleTime += rawMs;
      renderTotal += renderTime;
    }
    if (listener && (sampleTime >= tuning.sampleMs || !motion) && timestamp !== lastSample) {
      lastSample = timestamp;
      renderer.getDrawingBufferSize(drawingBuffer);
      listener({
        ...frameMetrics(frameTimes),
        renderTime: frameTimes.length ? renderTotal / frameTimes.length : renderTime, calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        particles: snowCount,
        geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
        width: drawingBuffer.x, height: drawingBuffer.y, dpr, renderer: rendererLabel,
      });
      frameTimes.length = 0;
      sampleTime = renderTotal = 0;
    }
    if (motion) requestFrame();
  }

  function requestFrame() {
    if (!animation && visible && !document.hidden && !contextLost && !disposed) animation = requestAnimationFrame(frame);
  }

  function pause() {
    if (animation) cancelAnimationFrame(animation);
    animation = previousTimestamp = sampleTime = renderTotal = warmupUntil = 0;
    frameTimes.length = 0;
  }

  function visibility() {
    if (document.hidden) pause();
    else requestFrame();
  }

  function loseContext(event: Event) {
    event.preventDefault();
    contextLost = true;
    pause();
    options.onUnavailable("context");
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) requestFrame();
    else pause();
  });
  intersection.observe(canvas);
  const pointerSurface = window;
  pointerSurface.addEventListener("pointermove", updatePointer as EventListener, { passive: true });
  pointerSurface.addEventListener("pointerleave", leavePointer);
  window.addEventListener("blur", leavePointer);
  document.addEventListener("visibilitychange", visibility);
  canvas.addEventListener("webglcontextlost", loseContext);
  resize();

  return {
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
      canvas.removeEventListener("webglcontextlost", loseContext);
      snow.dispose();
      glow.dispose();
      key.shadow.dispose();
      disposeObjects(scene);
      tree?.environment?.dispose();
      renderer.dispose();
      if (!contextLost) renderer.forceContextLoss();
    },
  };
}
