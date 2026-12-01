import { AdditiveBlending, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from "three";

export function createAtmosphere(strength: number) {
  const uniforms = {
    strength: { value: strength },
    time: { value: 0 },
    wind: { value: new Vector3() },
  };
  const material = new ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 surfaceUv;
      void main() {
        surfaceUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float strength;
      uniform float time;
      uniform vec3 wind;
      varying vec2 surfaceUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float valueNoise(vec2 p) {
        vec2 base = floor(p);
        vec2 f = smoothstep(0., 1., fract(p));
        return mix(mix(hash(base), hash(base + vec2(1., 0.)), f.x),
          mix(hash(base + vec2(0., 1.)), hash(base + vec2(1., 1.)), f.x), f.y);
      }
      void main() {
        vec2 uv = surfaceUv;
        vec2 p = vec2(uv.x * 2. - 1., uv.y * 2. - 1.);
        float windowLight = exp(-length((p - vec2(-.47, .42)) * vec2(2.5, 1.35)) * 2.4);
        float warmHaze = exp(-length((p - vec2(.44, -.31)) * vec2(1.6, 1.9)) * 2.3);
        vec2 drift = vec2(time * .017 + wind.x * .175, wind.z * .16);
        float medium = valueNoise(uv * 7. - drift) * .53 + valueNoise(uv * 15. + drift * 1.8) * .29 + .18;
        float edge = smoothstep(0., .22, uv.x) * (1. - smoothstep(.82, 1., uv.x));
        edge *= smoothstep(0., .18, uv.y) * (1. - smoothstep(.82, 1., uv.y));
        vec3 radiance = vec3(.13, .32, .28) * windowLight + vec3(.65, .23, .075) * warmHaze;
        gl_FragColor = vec4(radiance, edge * medium * strength * .69);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const veil = new Mesh(new PlaneGeometry(20, 10), material);
  veil.position.set(0, 3.4, -4.8);
  return { veil, uniforms };
}
