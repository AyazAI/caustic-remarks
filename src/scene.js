// The sunny side: a wall, a card frame with the tile in it, and the light in between.
// One unit is one tile width. The paper is at z = 0 and the sun is far away along +z.
import * as T from 'three';

const BEND = `
uniform sampler2D tSurf; uniform float uGrid, uGap, uW, uN, uThick;
// slope of the bumpy side -> sideways travel for each unit of drop
vec2 bend(vec2 p, float n) { float c = 1. / sqrt(1. + dot(p, p)), k = max(0., 1. - n * n * (1. - c * c)), g = (sqrt(k) - n * c) * c; return -p * g / (n + g); }
vec3 surf(vec2 s) { vec2 q = clamp(s, 0., 1.) * uGrid, f = floor(min(q, uGrid - 1.)); ivec2 i = ivec2(f); f = q - f; return mix(mix(texelFetch(tSurf, i, 0), texelFetch(tSurf, i + ivec2(1, 0), 0), f.x), mix(texelFetch(tSurf, i + ivec2(0, 1), 0), texelFetch(tSurf, i + ivec2(1, 1), 0), f.x), f.y).xyz; } // slope x, slope y, height in tile widths. s runs 0..1
`;
const LIGHT = `
uniform sampler2D tSpot, tGlow; uniform float uTime, uSoft, uExpose, uSun, uTilePitch, uPaper;
float ripple(vec2 p) { float a = 1.; vec2 q = p; for (int i = 0; i < 4; i++) { float t = uTime * .45 * (1. - .22 * float(i)); q = p + vec2(cos(t - q.x) + sin(t + q.y), sin(t - q.y) + cos(t + q.x)); a += 1. / length(vec2(p.x / (sin(q.x + t) / .005), p.y / (cos(q.y + t) / .005))); } a = 1.17 - pow(a / 4., 1.4); return pow(abs(a), 8.); }
vec3 sky(vec3 d) { float h = d.y * .5 + .5; vec3 c = mix(vec3(.75, .9, .95), vec3(.12, .42, .85), smoothstep(.35, 1., h)); c = mix(c, vec3(.05, .45, .5), smoothstep(.42, .1, h)); return c + vec3(1., .85, .55) * pow(max(0., dot(d, vec3(0., 0., 1.))), 90.) * 3.; }
vec3 wall(vec2 p) { // colour of the sunlit wall and the paper on it
  float e = max(abs(p.x), abs(p.y)), open = smoothstep(.8 - uSoft, .8 + uSoft, e);
  vec3 L = vec3(.10, .135, .17) * (1. - .35 * smoothstep(1.1, .5, e)) * uSun + vec3(1., .95, .86) * open * uSun * (.8 + .55 * min(1.6, ripple(mod(p * 2.1, 6.2831) - 250.)));
  vec2 u = p * .5 + .5; if (all(greaterThan(u, vec2(0.))) && all(lessThan(u, vec2(1.)))) L += (texture2D(tSpot, u).rgb * vec3(1., .95, .86) * .92 + texture2D(tGlow, u).rgb * vec3(1., .85, .6) * .05) * uSun;
  vec2 c = p / uTilePitch, f = abs(fract(c) - .5), id = floor(c); float r = fract(sin(dot(id, vec2(12.9, 78.2))) * 43758.5);
  vec3 pool = mix(vec3(.02, .36, .42), vec3(.06, .58, .60), r); pool = mix(pool, vec3(.55, .75, .73), smoothstep(.44, .475, max(f.x, f.y)));
  float sheet = 1. - smoothstep(uPaper - .003, uPaper + .003, e); return mix(pool, vec3(.93, .93, .9), sheet) * L;
}
vec3 tone(vec3 c) { c *= uExpose; c = c * (1. + c * .12) / (1. + c * .52); return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
`;

export function makeScene(canvas) {
  const gl = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false }); gl.autoClear = false; gl.outputColorSpace = T.LinearSRGBColorSpace;
  if (!gl.extensions.get('EXT_color_buffer_float')) gl.extensions.get('EXT_color_buffer_half_float');
  const S = 1024, target = (s, o) => new T.WebGLRenderTarget(s, s, { type: T.HalfFloatType, depthBuffer: false, magFilter: T.LinearFilter, minFilter: T.LinearFilter, ...o });
  const raw = target(S), spot = target(S / 2), g1 = target(128), g2 = target(128);
  const U = { tSurf: { value: null }, uGrid: { value: 256 }, uGap: { value: 2 }, uW: { value: 100 }, uN: { value: 1.49 }, tSpot: { value: spot.texture }, tGlow: { value: g2.texture }, uTime: { value: 0 }, uSoft: { value: 0.01 }, uExpose: { value: 1 }, uSun: { value: 1 }, uTilePitch: { value: 0.25 }, uPaper: { value: 0.68 }, uRays: { value: 0.5 }, uThick: { value: 0.1 } };
  const mat = (vertexShader, fragmentShader, o = {}) => new T.ShaderMaterial({ uniforms: { ...U, ...(o.uniforms || {}) }, vertexShader, fragmentShader, ...Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'uniforms')) });

  // ---- where the light lands: every cell of the tile is drawn where its light goes, brighter the more it is squeezed ----
  const lightScene = new T.Scene(), flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), shift = { value: 0 };
  const lightMat = mat(`${BEND} uniform float uShift; varying vec2 vS; void main() { vS = position.xy; vec3 q = surf(vS); vec2 at = vS - .5 + bend(q.xy, uN + uShift) * (uGap - q.z); gl_Position = vec4(at, 0., 1.); }`,
    `varying vec2 vS; void main() { vec2 a = dFdx(vS), b = dFdy(vS); gl_FragColor = vec4(vec3(min(300., abs(a.x * b.y - a.y * b.x) * ${(S * S / 4).toFixed(1)})), 1.); }`,
    { uniforms: { uShift: shift }, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendEquation: T.AddEquation, depthTest: false, depthWrite: false, side: T.DoubleSide });
  let lightMesh, bumps; const quad = new T.Mesh(new T.PlaneGeometry(2, 2)), post = new T.Scene().add(quad); quad.frustumCulled = false;
  const pass = (frag, uniforms) => new T.ShaderMaterial({ uniforms, vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: frag, depthTest: false, depthWrite: false });
  const disc = pass(`uniform sampler2D t; uniform float r; varying vec2 u; void main() { vec3 s = vec3(0.); for (int i = 0; i < 64; i++) { float k = (float(i) + .5) / 64., a = float(i) * 2.39996; s += texture2D(t, u + sqrt(k) * r * vec2(cos(a), sin(a))).rgb; } gl_FragColor = vec4(s / 64., 1.); }`, { t: { value: raw.texture }, r: { value: 0 } });
  const soft = pass(`uniform sampler2D t; uniform vec2 d; varying vec2 u; void main() { vec3 s = vec3(0.); float w = 0.; for (int i = -12; i <= 12; i++) { float x = float(i) / 6., g = exp(-x * x); s += min(vec3(30.), texture2D(t, u + d * x).rgb) * g; w += g; } gl_FragColor = vec4(s / w, 1.); }`, { t: { value: null }, d: { value: new T.Vector2() } });
  const run = (m, to) => { quad.material = m; gl.setRenderTarget(to); gl.render(post, flat); };

  // ---- the things you see ----
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(15, 1, 0.05, 100);
  const wall = new T.Mesh(new T.PlaneGeometry(40, 40), mat('varying vec2 p; void main() { p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', `${LIGHT} varying vec2 p; void main() { vec3 c = wall(p); float r = length(p); gl_FragColor = vec4(tone(c * mix(1., .45, smoothstep(1.5, 7., r))), 1.); }`)); scene.add(wall);
  scene.add(new T.Mesh(new T.SphereGeometry(45, 24, 16), mat('varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', `${LIGHT} varying vec3 d; void main() { gl_FragColor = vec4(tone(sky(normalize(d)) * .8 / uExpose), 1.); }`, { side: T.BackSide })));
  const solid = (color, o) => mat('varying vec3 n, w; void main() { n = mat3(modelMatrix) * normal; w = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }',
    `${LIGHT} varying vec3 n, w; uniform vec3 c; void main() { vec3 m = normalize(n); if (!gl_FrontFacing) m = -m; float s = max(0., m.z); vec3 l = vec3(.34, .37, .38) + vec3(.3, .42, .42) * max(0., -m.z) + vec3(.12) * max(0., m.y) + vec3(1., .95, .86) * s; gl_FragColor = vec4(tone(c * l * uSun), 1.); }`, { uniforms: { c: { value: new T.Color(color) } }, side: T.DoubleSide, ...o });
  const rig = new T.Group(); scene.add(rig);
  const ring = new T.Shape([[-.8, -.8], [.8, -.8], [.8, .8], [-.8, .8]].map(a => new T.Vector2(...a))); ring.holes.push(new T.Path([[-.5, -.5], [-.5, .5], [.5, .5], [.5, -.5]].map(a => new T.Vector2(...a))));
  const frame = new T.Mesh(new T.ExtrudeGeometry(ring, { depth: 0.03, bevelEnabled: false }), solid('#ff4a35')); rig.add(frame);
  const rods = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => { const m = new T.Mesh(new T.CylinderGeometry(0.018, 0.018, 1, 12).rotateX(Math.PI / 2).translate(0, 0, 0.5), solid('#ffc53d')); m.position.set(x * 0.74, y * 0.74, 0); scene.add(m); return m; });
  // the tile seen from the sunny side: follow the eye's ray in through the flat side, out through the bumps and on to the wall
  const glassV = 'varying vec3 w; varying vec2 s; void main() { vec4 q = modelMatrix * vec4(position, 1.); w = q.xyz; s = position.xy + .5; gl_Position = projectionMatrix * viewMatrix * q; }';
  const front = new T.Mesh(new T.PlaneGeometry(1, 1), mat(glassV, `${BEND}${LIGHT} varying vec3 w; varying vec2 s; void main() {
    vec3 v = normalize(w - cameraPosition), nz = vec3(0., 0., 1.); vec3 i = refract(v, nz, 1. / uN); vec2 a = s; float t = uThick; for (int k = 0; k < 3; k++) { a = s + i.xy / -i.z * t; t = uThick + surf(clamp(a, 0., 1.)).z; }
    float F = .04 + .96 * pow(1. + v.z, 5.); vec3 c;
    if (any(lessThan(a, vec2(0.))) || any(greaterThan(a, vec2(1.)))) c = vec3(.25, .62, .6) * .35 * uSun;
    else { vec3 q = surf(a), m = normalize(vec3(q.xy, 1.)); vec3 o = refract(i, m, uN); if (dot(o, o) < .1) c = vec3(.35, .6, .62) * .5 * uSun; else if (o.z > -.02) c = sky(o) * uSun * .6; else { vec2 h = w.xy + (a - s) + o.xy / -o.z * (uGap - q.z); c = wall(h) * vec3(.88, .96, .94); } }
    gl_FragColor = vec4(tone(mix(c, sky(reflect(v, nz)) * uSun * .8, F)), 1.); }`)); rig.add(front);
  const rim = new T.Mesh(new T.BoxGeometry(1, 1, 1), mat('varying vec3 n, w; void main() { n = normal; w = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }', `${LIGHT} varying vec3 n, w; void main() { if (abs(n.z) > .5) discard; vec3 v = normalize(w - cameraPosition); gl_FragColor = vec4(tone((vec3(.12, .5, .47) + sky(reflect(v, n)) * .2) * uSun * .8), .85); }`, { transparent: true })); rig.add(rim);
  // the light itself, a few hundred rays of it
  const R = 30, seg = []; for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) { const x = (i + 0.5) / R, y = (j + 0.5) / R; seg.push(x, y, 0, x, y, 1, x, y, 0, x, y, -1); }
  const rays = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array(seg), 3)), mat(`${BEND} varying float a; void main() { vec3 q = surf(position.xy); vec2 p = position.xy - .5; float z = uGap - q.z; if (position.z > 0.) { p += bend(q.xy, uN) * z; z = .002; } a = position.z < 0. ? 0. : position.z > 0. ? .12 : 1.; if (position.z < 0.) z = uGap + 1.6; gl_Position = projectionMatrix * viewMatrix * vec4(p, z, 1.); }`, `uniform float uRays, uSun; varying float a; void main() { gl_FragColor = vec4(vec3(1., .86, .5) * uRays * uSun * a, 1.); }`, { transparent: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, depthWrite: false })); rays.frustumCulled = false; rays.renderOrder = 2; scene.add(rays); front.renderOrder = 3; rim.renderOrder = 4;

  let grid = 0;
  function surface(h, n, W) { // h in mm on n by n cells, picture row 0 at the top
    const m = n + 1, d = new Float32Array(m * m * 4), cell = W / n, at = (i, j) => h[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))];
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const a = at(i - 1, j - 1), b = at(i, j - 1), c = at(i - 1, j), e = at(i, j), q = ((m - 1 - j) * m + i) * 4; d[q] = (b + e - a - c) / (2 * cell); d[q + 1] = -(c + e - a - b) / (2 * cell); d[q + 2] = (a + b + c + e) / 4 / W; d[q + 3] = 1; }
    if (grid !== n) {
      grid = n; U.tSurf.value?.dispose(); U.tSurf.value = new T.DataTexture(null, m, m, T.RGBAFormat, T.FloatType);
      if (lightMesh) { lightMesh.geometry.dispose(); lightScene.clear(); rig.remove(bumps); }
      const g = new T.PlaneGeometry(1, 1, n, n).translate(0.5, 0.5, 0); lightMesh = new T.Mesh(g, lightMat); lightMesh.frustumCulled = false; lightScene.add(lightMesh);
      // the bumpy side, for looking at the tile itself
      bumps = new T.Mesh(g, mat(`${BEND} varying vec3 w, m; void main() { vec3 q = surf(position.xy); m = vec3(q.xy, 1.); w = vec3(position.xy - .5, uGap - q.z); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
        `${BEND}${LIGHT} varying vec3 w, m; void main() { if (gl_FrontFacing) discard; vec3 v = normalize(w - cameraPosition), k = -normalize(m); float F = .04 + .96 * pow(1. - max(0., dot(-v, k)), 5.);
          vec3 r = reflect(v, k), i = refract(v, k, 1. / uN), o = refract(i, vec3(0., 0., 1.), uN); vec2 g = m.xy;
          float lit = .5 + dot(g, normalize(vec2(.8, -.7))) * 2.2; vec3 body = mix(vec3(.01, .2, .25), vec3(.62, .93, .9), smoothstep(-.1, 1.1, lit)); // light raking across the slopes
          float bar = smoothstep(.0, .06, sin(r.y * 9. + r.x * 5.)) * .16, s = pow(max(0., dot(r, normalize(vec3(.5, .55, -.67)))), 40.); gl_FragColor = vec4(tone((body + bar + s * vec3(1., .9, .6) * .8) / uExpose), 1.); }`, { side: T.DoubleSide })); bumps.frustumCulled = false; rig.add(bumps);
    }
    const t = U.tSurf.value; t.image = { data: d, width: m, height: m }; t.needsUpdate = true; U.uGrid.value = n; edits++;
  }
  let was = '', edits = 0;
  function caustic(gap, W) {
    const now = [gap, W, edits].join(); if (now === was) return; was = now;
    U.uGap.value = gap / W; U.uW.value = W; U.uSoft.value = 0.0093 * gap / W / 2; U.uTilePitch.value = 25 / W;
    gl.setClearColor(0, 1); gl.setRenderTarget(raw); gl.clear(); const c = gl.getContext(), base = U.uN.value;
    // plastic bends blue a little more than red
    for (const [k, d] of [[0, -0.003], [1, 0], [2, 0.006]]) { shift.value = d; c.colorMask(k === 0, k === 1, k === 2, true); gl.state.buffers.color.setLocked(true); gl.render(lightScene, flat); gl.state.buffers.color.setLocked(false); } c.colorMask(true, true, true, true); U.uN.value = base;
    disc.uniforms.r.value = 0.0093 * gap / W / 2 / 2; run(disc, spot);
    soft.uniforms.t.value = spot.texture; soft.uniforms.d.value.set(0.035, 0); run(soft, g1); soft.uniforms.t.value = g1.texture; soft.uniforms.d.value.set(0, 0.035); run(soft, g2); gl.setRenderTarget(null);
  }
  function draw({ gap, W, thick, view }) { // thick: mm from the flat side to the average bump
    caustic(gap, W); const t = thick / W, z = gap / W; U.uThick.value = t; rig.position.z = z; frame.position.z = t - 0.03; front.position.z = t;
    rim.scale.set(1, 1, t); rim.position.z = t / 2; if (bumps) { bumps.position.z = 0; }
    for (const r of rods) r.scale.z = z + t + 0.05;
    cam.position.set(...view.eye); cam.lookAt(...view.at); gl.setRenderTarget(null); gl.setClearColor(0x7cc9cf, 1); gl.clear(); gl.render(scene, cam);
  }
  function lens(fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
  function resize(w, h, dpr, off = [0, 0]) { gl.setPixelRatio(dpr); gl.setSize(w, h, false); cam.aspect = w / h; cam.setViewOffset(w, h, off[0], off[1], w, h); cam.updateProjectionMatrix(); }
  function readSpot() { const s = S / 2, d = new Uint16Array(s * s * 4); gl.readRenderTargetPixels(spot, 0, 0, s, s, d); const o = new Float32Array(s * s); for (let i = 0; i < s * s; i++) o[i] = T.DataUtils.fromHalfFloat(d[i * 4 + 1]); return { s, o }; }
  return { gl, U, cam, surface, draw, resize, lens, readSpot };
}
