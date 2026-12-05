import { BufferAttribute, BufferGeometry, CanvasTexture, Points, ShaderMaterial, Vector2, Vector3 } from "three";
import { seededRandom } from "@/lib/christmas/physics";
import { snowPlanes, snowfallSeeds } from "@/lib/christmas/snow-layers";
import { observeSnowMask } from "./snow-mask";

const vertexShader = /* glsl */ `
  attribute vec4 aFlake;
  uniform float uTime, uScale, uTurbulence, uInteraction, uAtmosphere, uDaylight;
  uniform vec2 uSize, uCursor, uParallax;
  uniform vec3 uWind;
  uniform sampler2D uMask;
  varying vec4 vFlake;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f*f*(3.-2.*f);
    return mix(mix(hash(i), hash(i+vec2(1.,0.)),u.x),
               mix(hash(i+vec2(0.,1.)), hash(i+1.),u.x),u.y);
  }

  void main() {
    float depth = aFlake.w * .5;
    float seed = aFlake.z;
    float size = ${snowPlanes[0].size.toFixed(1)};
    float speed = ${snowPlanes[0].speed.toFixed(1)};
    float opacity = ${snowPlanes[0].opacity.toFixed(2)};
    float sway = ${snowPlanes[0].drift.toFixed(1)};
    if (aFlake.w > 1.5) {
      size = ${snowPlanes[2].size.toFixed(1)}; speed = ${snowPlanes[2].speed.toFixed(1)};
      opacity = ${snowPlanes[2].opacity.toFixed(2)}; sway = ${snowPlanes[2].drift.toFixed(1)};
    } else if (aFlake.w > .5) {
      size = ${snowPlanes[1].size.toFixed(1)}; speed = ${snowPlanes[1].speed.toFixed(1)};
      opacity = ${snowPlanes[1].opacity.toFixed(2)}; sway = ${snowPlanes[1].drift.toFixed(1)};
    }

    float diameter = .68 + seed * .88;
    float drag = .72 + fract(seed * 19.17) * .72;
    // Terminal speed from the ratio of mass to projected area and drag.
    float fall = speed * sqrt(diameter / drag);
    vec2 span = uSize + 100.;
    vec2 p = aFlake.xy * span;
    float t = uTime;
    float slowNoise = noise(vec2(p.x * .009, t * .22 + aFlake.y * 5.));
    float fineNoise = noise(vec2(p.y * .017 + seed * 8., t * .42));
    p.y += t * fall + (fineNoise - .5) * sway * .55;
    p.x += t * (2.5 + depth * 6.) + sin(t * (.76 + seed * 1.16) + seed * 38.) * sway * .5;
    p.x += ((slowNoise - .5) * sway * 2.3 + (fineNoise - .5) * sway * .7) * uTurbulence;
    p.x += uWind.x * (9. + 19. * depth);
    p.y += uWind.z * depth * 9.;
    p = mod(p, span) - 50. + uParallax * (3. + depth * 15.);

    vec2 delta = p - uCursor;
    float distanceToPointer = length(delta);
    float radius = 88. + depth * 85.;
    p += delta / max(12., distanceToPointer) *
      (1. - smoothstep(9., radius, distanceToPointer)) * uInteraction * (20. + depth * 31.);

    vec2 uv = vec2(p.x / uSize.x, 1. - p.y / uSize.y);
    float occupied = texture2D(uMask, clamp(uv, 0., 1.)).a;
    gl_Position = occupied > .995
      ? vec4(2., 2., 2., 1.) : vec4(uv * 2. - 1., mix(.94,.22,depth), 1.);
    gl_PointSize = clamp(size * diameter * uScale * (1. + .12 * uDaylight), 1., 26.);
    vFlake = vec4(opacity * (.57 + fract(seed * 47.3) * .43) * (.82 + .18 * uAtmosphere),
      seed, depth, seed * 61. + t * (seed - .49) * 2.3);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMask;
  uniform vec2 uBuffer;
  uniform float uDaylight;
  varying vec4 vFlake;
  void main() {
    float protection = texture2D(uMask, gl_FragCoord.xy / uBuffer).a;
    if (protection > .995) discard;
    vec2 uv = gl_PointCoord * 2. - 1.;
    float c = cos(vFlake.w), s = sin(vFlake.w);
    vec2 p = mat2(c,-s,s,c) * uv;
    p.y *= 1. + vFlake.y * .42;
    float r = length(p);
    float angle = atan(p.y, p.x);
    float branches = vFlake.y < .24 ? 4. : 6.;
    float petals = .5 + .5 * cos(angle * branches);
    float border = mix(.65 + petals * .19, .80 + petals * .045, vFlake.z);
    border += sin(angle * 3. + vFlake.y * 9.) * .075;
    float feather = mix(.11, .36, vFlake.z);
    float core = 1. - smoothstep(border - feather, border + .035, r);
    float halo = (1. - smoothstep(.34, .98, r)) * .18;
    float edge = (1. - smoothstep(.72, .99, r)) * (1. - core) * uDaylight * .9;
    vec3 white = mix(vec3(.83,.91,1.), vec3(1.,.87,.67), smoothstep(.78,1.,vFlake.y) * .64);
    vec3 color = mix(white, vec3(.25,.31,.40), edge / max(core + edge, .001));
    gl_FragColor = vec4(color, (core + halo + edge) * vFlake.x * (1. - protection));
    #include <colorspace_fragment>
  }
`;

export function createSnow(canvas: HTMLCanvasElement, count: number, daylight: boolean, redraw: () => void) {
  const geometry = new BufferGeometry();
  // Three uses the position attribute for the draw count. Motion lives entirely in aFlake.
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute("aFlake", new BufferAttribute(snowfallSeeds(count, seededRandom(7751)), 4));
  const protection = observeSnowMask(canvas, () => {
    mask.needsUpdate = true;
    redraw();
  });
  const mask = new CanvasTexture(protection.mask);
  mask.generateMipmaps = false;
  const uniforms = {
    uMask: { value: mask }, uTime: { value: 0 }, uScale: { value: 1 },
    uSize: { value: new Vector2(1, 1) }, uBuffer: { value: new Vector2(1, 1) },
    uCursor: { value: new Vector2(-1000, -1000) }, uParallax: { value: new Vector2() },
    uTurbulence: { value: 1 }, uInteraction: { value: 0 }, uWind: { value: new Vector3() },
    uAtmosphere: { value: 1 }, uDaylight: { value: daylight ? 1 : 0 },
  };
  const points = new Points(geometry, new ShaderMaterial({
    uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, toneMapped: false,
  }));
  points.frustumCulled = false;
  return {
    points, uniforms,
    dispose() {
      protection.dispose();
      mask.dispose();
    },
  };
}
