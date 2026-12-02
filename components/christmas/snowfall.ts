import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, Vector3 } from "three";
import { seededRandom } from "@/lib/christmas/physics";

const vertexShader = /* glsl */ `
  attribute vec4 aFlake;
  uniform float uTime;
  uniform float uScale;
  uniform float uTurbulence;
  uniform float uInteraction;
  uniform vec3 uWind;
  uniform vec3 uPointer;
  varying float vOpacity;
  varying float vSeed;
  void main() {
    float seed = aFlake.x;
    float mass = aFlake.y;
    float drag = aFlake.z;
    // Approximated settling velocity under gravity and quadratic drag.
    float settlingSpeed = .17 * sqrt(9.81 * mass / drag);
    float falling = mod(uTime, 13. / settlingSpeed) * settlingSpeed;
    vec3 p = position;
    p.y = 8. - mod(8. - p.y + falling, 13.);
    float field = uTime * (.46 + drag * .25) + p.z * .71 + seed * 6.283;
    p.x += (sin(field) * .38 + sin(field * 2.13 + p.y) * .11) * uTurbulence;
    p.z += cos(field * .71 + p.y * .33) * .29 * uTurbulence;
    p += uWind * sin(field * .38) * (.25 + mass * .13);
    vec3 delta = p - uPointer;
    float distanceToPointer = length(delta);
    p += delta / max(distanceToPointer, .1) * (1. - smoothstep(.15, 1.85, distanceToPointer)) * uInteraction * .75;
    vec4 mv = modelViewMatrix * vec4(p, 1.);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp((3. + aFlake.w * 7.) * uScale / max(.9, -mv.z * .56), 1., 24.);
    vOpacity = (.25 + seed * .58) * smoothstep(-5., -3.8, p.y) * (1. - smoothstep(6.8, 8., p.y));
    vSeed = seed;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAtmosphere;
  varying float vOpacity;
  varying float vSeed;
  void main() {
    vec2 pt = gl_PointCoord - .5;
    float distanceToCenter = length(pt);
    float core = 1. - smoothstep(.09, .47, distanceToCenter);
    float halo = exp(-dot(pt, pt) * 13.) * .25 * vSeed;
    vec3 tint = mix(uColor, vec3(1., .53, .18), smoothstep(.91, .99, vSeed));
    gl_FragColor = vec4(tint, (core + halo) * vOpacity * (.55 + .45 * uAtmosphere));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createSnow(count: number, muted: boolean) {
  const random = seededRandom(7751);
  const positions = new Float32Array(count * 3);
  const flakes = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    positions.set([(random() - .5) * 23, random() * 13 - 5, random() * 16 - 12], i * 3);
    flakes.set([random(), .4 + random(), .75 + random(), random()], i * 4);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("aFlake", new BufferAttribute(flakes, 4));
  const uniforms = {
    uTime: { value: 0 },
    uScale: { value: 1 },
    uTurbulence: { value: 1 },
    uInteraction: { value: 1 },
    uWind: { value: new Vector3() },
    uPointer: { value: new Vector3(100, 100, 100) },
    uAtmosphere: { value: 1 },
    uColor: { value: new Color(muted ? "#c5ac87" : "#fff4da") },
  };
  const material = new ShaderMaterial({
    uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false,
    ...(muted ? {} : { blending: AdditiveBlending }),
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  return { points, uniforms };
}
