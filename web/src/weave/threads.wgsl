// The page as cloth. Warps run from top to bottom and stay. Wefts run from side to side: the old ones
// are pulled out, the new ones are laid in. Every thread is a chain of points in pixels of the stage.

struct Stage {
  size: vec2f,
  scale: vec2f,
  cloth: vec4f,
  hand: vec4f,
  warps: f32,
  rows: f32,
  time: f32,
  step: f32,
  show: f32,
  calm: f32,
  lay: f32,
  unused: f32,
}

const N = 48u;
const NEVER = 1e8;
const OUTSIDE = 7.0;

@group(0) @binding(0) var<uniform> stage: Stage;

fn hash(n: f32) -> f32 {
  return fract(sin(n * 127.1 + 11.7) * 43758.5453);
}

// ---------------------------------------------------------------- moving

@group(0) @binding(1) var<storage, read_write> place: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> before: array<vec4f>;
@group(0) @binding(3) var<storage, read> begin: array<f32>;

fn rowAt(y: f32) -> u32 {
  return u32(clamp((y - stage.cloth.y) / stage.cloth.w * stage.rows, 0.0, stage.rows - 1.0));
}

fn warp(id: u32) {
  let warps = u32(stage.warps);
  let rows = u32(stage.rows);
  let x = stage.cloth.x + (f32(id) + 0.5) / stage.warps * stage.cloth.z;
  for (var k = 0u; k < N; k++) {
    let y = stage.cloth.y - OUTSIDE + (stage.cloth.w + 2.0 * OUTSIDE) * f32(k) / f32(N - 1u);
    let row = rowAt(y);
    let out = stage.time - begin[warps + row];
    let laid = stage.time - begin[warps + rows + row];
    let loose = smoothstep(0.0, 0.2, out) * (1.0 - smoothstep(0.0, 0.25, laid));
    // A thread that is pulled out from between them makes the others hum like strings.
    let pluck = select(0.0, exp(-out * 5.0) * sin(out * 44.0 + f32(id) * 0.07) * 4.5, out > 0.0);
    let breath = sin(stage.time * 2.3 + f32(id) * 0.05 + y * 0.01) * 1.4 * loose;
    let at = place[id * N + k].xyz;
    let goal = vec3f(x + pluck + breath, y, 0.0);
    place[id * N + k] = vec4f(mix(at, goal, mix(1.0, 0.24, loose)), 0.0);
  }
}

fn pulled(id: u32) {
  let row = f32(id - u32(stage.warps));
  let y = stage.cloth.y + (row + 0.5) / stage.rows * stage.cloth.w;
  let left = stage.cloth.x - OUTSIDE;
  let long = stage.cloth.z + 2.0 * OUTSIDE;
  let link = long / f32(N - 1u);
  let since = stage.time - begin[id];
  let first = id * N;
  if (since <= 0.0) {
    for (var k = 0u; k < N; k++) {
      let p = vec4f(left + link * f32(k), y, 0.0, 0.0);
      place[first + k] = p;
      before[first + k] = p;
    }
    return;
  }
  // The thread slides out to the right, faster and faster. Between the cloth and the hand it is tight, and
  // behind the hand it falls. The same numbers are in travel.ts.
  let fast = 3400.0;
  let gain = 11000.0;
  let ramp = fast / gain;
  let slid = select(0.5 * gain * ramp * ramp + fast * (since - ramp), 0.5 * gain * since * since, since < ramp);
  let edge = left + long;
  let dt = stage.step;
  let seed = hash(row);
  let aim = stage.hand.xy + vec2f(hash(row + 3.0) - 0.5, hash(row + 5.0) - 0.5) * vec2f(14.0, 18.0);
  let reach = aim - vec2f(edge, y);
  let way = max(length(reach), 1.0);
  let along = reach / way;
  let drop = vec3f(along * (900.0 + 500.0 * seed) + vec2f(340.0 * (hash(row + 7.0) - 0.4), 260.0), 420.0 * (seed - 0.5));
  var p: array<vec3f, 48>;
  var q: array<vec3f, 48>;
  var held: array<bool, 48>;
  for (var k = 0u; k < N; k++) {
    let was = place[first + k].xyz;
    let x = left + link * f32(k) + slid;
    let far = x - edge;
    held[k] = far < way;
    if (far < 0.0) {
      p[k] = vec3f(x, y, 0.0);
      q[k] = p[k];
      continue;
    }
    if (held[k]) {
      let t = far / way;
      let bow = sin(t * 3.14159265);
      p[k] = vec3f(vec2f(edge, y) + along * far + vec2f(0.0, bow * (6.0 + 16.0 * seed + 3.0 * sin(stage.time * 70.0 + row))), 26.0 * t * (0.4 + seed));
      q[k] = p[k] - drop * dt;
      continue;
    }
    let speed = (was - before[first + k].xyz) * (1.0 - 1.4 * dt);
    let a = was.x * 0.011 + stage.time * 3.1 + seed * 6.0;
    let b = was.y * 0.013 - stage.time * 2.4 + seed * 9.0;
    q[k] = was;
    p[k] = was + speed + vec3f(sin(b) * 700.0, 2500.0 + cos(a) * 420.0, sin(a + b) * 900.0) * dt * dt;
  }
  for (var turn = 0u; turn < 14u; turn++) {
    for (var k = 0u; k < N - 1u; k++) {
      let gap = p[k + 1u] - p[k];
      let far = max(length(gap), 0.0001);
      let off = gap * ((far - link) / far);
      if (held[k] && held[k + 1u]) { continue; }
      if (held[k]) { p[k + 1u] -= off; }
      else if (held[k + 1u]) { p[k] += off; }
      else { p[k] += off * 0.5; p[k + 1u] -= off * 0.5; }
    }
    // A little stiffness, so that a thread bends and doesn't fold.
    for (var k = 1u; k < N - 1u; k++) {
      if (!held[k]) { p[k] = mix(p[k], (p[k - 1u] + p[k + 1u]) * 0.5, 0.045); }
    }
  }
  for (var k = 0u; k < N; k++) {
    before[first + k] = vec4f(q[k], 0.0);
    place[first + k] = vec4f(p[k], 0.0);
  }
}

fn laid(id: u32) {
  let row = id - u32(stage.warps) - u32(stage.rows);
  let y = stage.cloth.y + (f32(row) + 0.5) / stage.rows * stage.cloth.w;
  let left = stage.cloth.x - OUTSIDE;
  let long = stage.cloth.z + 2.0 * OUTSIDE;
  let since = stage.time - begin[id];
  let turned = row % 2u == 1u;
  let head = clamp(since / stage.lay, 0.0, 1.0);
  for (var k = 0u; k < N; k++) {
    var way = f32(k) / f32(N - 1u);
    if (turned) { way = 1.0 - way; }
    let there = min(way, head);
    let age = since - way * stage.lay;
    let x = left + long * select(there, 1.0 - there, turned);
    // It lands a little too low, is beaten up against the rows above it, and trembles until it lies still.
    let swing = select(0.0, exp(-age * 9.0) * cos(age * 34.0 + hash(f32(row)) * 2.0), age > 0.0);
    place[id * N + k] = vec4f(x, y + 15.0 * swing, 14.0 * max(0.0, swing), age);
  }
}

@compute @workgroup_size(16)
fn pull(@builtin(global_invocation_id) at: vec3u) {
  let warps = u32(stage.warps);
  let rows = u32(stage.rows);
  if (at.x < warps) { warp(at.x); }
  else if (at.x < warps + rows) { pulled(at.x); }
  else if (at.x < warps + 2u * rows) { laid(at.x); }
}

// ---------------------------------------------------------------- drawing

@group(0) @binding(1) var<storage, read> points: array<vec4f>;
@group(0) @binding(4) var smooth_: sampler;
@group(0) @binding(5) var found: texture_2d<f32>;
@group(0) @binding(6) var mended: texture_2d<f32>;

const PIECES = 4u;

struct Fibre {
  @builtin(position) at: vec4f,
  @location(0) across: f32,
  @location(1) along: f32,
  @location(2) @interpolate(flat) id: u32,
  @location(3) deep: f32,
  @location(4) dir: vec2f,
  @location(5) age: f32,
  @location(6) x: f32,
}

fn spline(a: vec3f, b: vec3f, c: vec3f, d: vec3f, t: f32) -> vec3f {
  return 0.5 * (2.0 * b + (c - a) * t + (2.0 * a - 5.0 * b + 4.0 * c - d) * t * t + (3.0 * b - a - 3.0 * c + d) * t * t * t);
}

fn fibre(vertex: u32, instance: u32, shade: bool) -> Fibre {
  let id = instance / (N - 1u);
  let k = instance % (N - 1u);
  let first = id * N;
  let a = points[first + max(k, 1u) - 1u];
  let b = points[first + k];
  let c = points[first + k + 1u];
  let d = points[first + min(k + 2u, N - 1u)];
  let t = f32(vertex / 2u) / f32(PIECES);
  let side = f32(vertex % 2u) * 2.0 - 1.0;
  let p = spline(a.xyz, b.xyz, c.xyz, d.xyz, t);
  let ahead = spline(a.xyz, b.xyz, c.xyz, d.xyz, t + 0.02) - spline(a.xyz, b.xyz, c.xyz, d.xyz, t - 0.02);
  let dir = normalize(ahead.xy + vec2f(1e-5, 0.0));
  let warps = u32(stage.warps);
  let rows = u32(stage.rows);
  var wide = select(stage.cloth.w / stage.rows, stage.cloth.z / stage.warps, id < warps) * 0.57;
  if (id < warps) {
    // Without the rows between them the warps are thin strings.
    let row = u32(clamp((p.y - stage.cloth.y) / stage.cloth.w * stage.rows, 0.0, stage.rows - 1.0));
    let free = smoothstep(0.0, 0.22, stage.time - starts[warps + row]) * (1.0 - smoothstep(0.0, 0.2, stage.time - starts[warps + rows + row]));
    wide *= mix(1.0, 0.56, free);
  }
  var out: Fibre;
  out.id = id;
  out.across = side;
  out.dir = dir;
  out.deep = p.z;
  out.x = p.x;
  let along = (f32(k) + t) / f32(N - 1u);
  out.along = along;
  out.age = mix(b.w, c.w, t);
  var at = p.xy;
  if (shade) {
    wide = wide * 2.6 + 3.0;
    at += vec2f(9.0, 15.0) + p.z * vec2f(0.10, 0.18);
  }
  at += vec2f(-dir.y, dir.x) * side * wide;
  let ndc = at / stage.size * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  out.at = vec4f(ndc, 0.5, 1.0);
  let fresh = id >= warps + rows;
  let old = id >= warps && !fresh;
  // Threads that are not there yet, and shadows of threads that lie in the cloth, are moved out of the picture.
  let missing = (fresh && begin_(id) > stage.time) || (shade && !(old && begin_(id) < stage.time));
  if (missing) { out.at = vec4f(3.0, 3.0, 3.0, 1.0); }
  return out;
}

@group(0) @binding(3) var<storage, read> starts: array<f32>;
fn begin_(id: u32) -> f32 { return starts[id]; }

@vertex
fn thread(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> Fibre {
  return fibre(vertex, instance, false);
}

@vertex
fn shadow(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> Fibre {
  return fibre(vertex, instance, true);
}

@fragment
fn dark(in: Fibre) -> @location(0) vec4f {
  let soft = 1.0 - in.across * in.across;
  return vec4f(0.05, 0.07, 0.16, 1.0) * 0.13 * soft * soft * stage.show;
}

struct Seen {
  @location(0) color: vec4f,
  @builtin(frag_depth) depth: f32,
}

const BARE = vec3f(0.925, 0.905, 0.86);
const BLUE = vec3f(0.141, 0.278, 0.941);

@fragment
fn paint(in: Fibre) -> Seen {
  let warps = u32(stage.warps);
  let rows = u32(stage.rows);
  let cloth = stage.cloth;
  var out: Seen;
  var tint: vec3f;
  var bare = 0.0;
  var over = 0.0;
  var slope = 0.0;
  var woven = 0.0;
  var close = 0.0;
  let round = sqrt(max(0.0, 1.0 - in.across * in.across * 0.92));
  var long = 0.0;
  if (in.id < warps) {
    let y = cloth.y - OUTSIDE + (cloth.w + 2.0 * OUTSIDE) * in.along;
    long = y;
    let r = (y - cloth.y) / cloth.w * stage.rows;
    let row = u32(clamp(r, 0.0, stage.rows - 1.0));
    let uv = vec2f((f32(in.id) + 0.5) / stage.warps, clamp((y - cloth.y) / cloth.w, 0.002, 0.998));
    let gone = smoothstep(0.0, 0.16, stage.time - starts[warps + row]);
    let here = stage.time - starts[warps + rows + row];
    let new_ = smoothstep(0.05, 0.4, here);
    tint = mix(mix(textureSampleLevel(found, smooth_, uv, 0.0).rgb, BARE, gone), textureSampleLevel(mended, smooth_, uv, 0.0).rgb, new_);
    bare = gone * (1.0 - new_);
    woven = max(1.0 - gone, smoothstep(0.0, 0.1, here)) * step(0.0, r) * step(r, stage.rows);
    let angle = 3.14159265 * (r - 0.5 + f32(in.id));
    over = -cos(angle);
    slope = sin(angle);
  } else {
    let fresh = in.id >= warps + rows;
    let row = in.id - warps - select(0u, rows, fresh);
    let uv = vec2f(clamp((in.along * (cloth.z + 2.0 * OUTSIDE) - OUTSIDE) / cloth.z, 0.002, 0.998), (f32(row) + 0.5) / stage.rows);
    long = in.along * cloth.z;
    if (fresh) {
      tint = mix(BLUE, textureSampleLevel(mended, smooth_, uv, 0.0).rgb, smoothstep(0.06, 0.42, in.age));
      woven = smoothstep(0.0, 0.06, in.age);
      close = 0.2 * (1.0 - woven);
    } else {
      tint = textureSampleLevel(found, smooth_, uv, 0.0).rgb;
      woven = 1.0 - smoothstep(cloth.x + cloth.z, cloth.x + cloth.z + OUTSIDE, in.x);
      close = 0.24 * (1.0 - woven) + in.deep * 0.0004;
    }
    let c = (in.x - cloth.x) / cloth.z * stage.warps;
    let angle = 3.14159265 * (c - 0.5 + f32(row));
    over = cos(angle);
    slope = -sin(angle);
  }
  over *= woven;
  slope *= woven;
  // A round thread, twisted from three thinner ones, with the light from the top left.
  let twist = sin((long / 7.0 + in.across * 0.62 + f32(in.id) * 0.37) * 6.2831853);
  let n = normalize(vec3f(vec2f(-in.dir.y, in.dir.x) * in.across * 0.9 + in.dir * (slope * 0.45 + twist * 0.10), round + 0.12));
  let light = max(0.0, dot(n, normalize(vec3f(-0.42, -0.58, 0.72))));
  let shine = pow(max(0.0, dot(n, normalize(vec3f(-0.24, -0.33, 0.91)))), 24.0) * 0.10;
  // Pale cloth lets the light through, so its gaps are never as dark as those of dark cloth.
  let pale = dot(tint, vec3f(0.3, 0.59, 0.11));
  let deep = mix(1.0, mix(0.58, 0.84, pale * pale) + mix(0.50, 0.22, pale * pale) * smoothstep(-0.7, 0.75, over), woven);
  var color = tint * mix(0.50 + 0.68 * light, 0.42 + 0.76 * light, bare) * deep * (1.0 + 0.05 * twist) + shine;
  // Loose threads are a little lighter than the cloth they came from, so that dark pages can be seen falling.
  color = mix(color, color * 1.12 + 0.02, 1.0 - woven);
  out.color = vec4f(color, 1.0) * stage.show;
  out.depth = clamp(0.5 - over * 0.05 - close - round * 0.004, 0.0, 1.0);
  return out;
}
