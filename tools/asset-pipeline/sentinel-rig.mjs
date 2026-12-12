// The Quarry Sentinel's skeleton and clips (12 Dec 2026). Its model ("Boss Emiss Test" by BlakkMato, CC BY 4.0) came
// as one still mesh, so this builds it a skeleton, binds the mesh to it, and authors the clips the enemy plays:
//
//   Idle (4 s loop)    breathing, a slow look about, the fists flexing
//   Walk (1.4 s loop)  a heavy stomp: legs and knees, a bob on each footfall, arms swinging against the legs
//   Jab (1.6 s)        the Piston Jab: pull the right fist back and twist (wind-up), drive it straight out (strike), settle
//   Quake (2.45 s)     the Ironglass Quake: both fists high overhead, back arched (wind-up), slam them to the ground ahead
//                      with the knees giving (strike), rise (recover)
//   Guard (1 s)        forearms crossed before the chest, held
//   Stagger (0.8 s)    rocked back, arms flung, recovering
//   Death (2 s)        knees buckle, it falls forward onto its front
//
// The attack clips are laid out for CreatureBody, which plays the first 45% over the wind-up, the next 25% over the
// strike and the rest over the recovery, whatever their lengths in the rules. Bones have no rest rotation, so a pose is
// plain Euler angles (degrees) per bone: +x tips a bone's far end backward (an arm hanging down swings back; the chest
// tips forward), +y turns toward the model's left (+x), +z swings a hanging left arm outward.
import * as THREE from 'three';

/** Joint positions in the model's own frame (metres; it stands 5.33 tall, facing +z). Measured from its parts. */
const JOINTS = {
  root: [0, 0, 0, null],
  hips: [0, 1.3, -0.05, 'root'],
  chest: [0, 2.1, -0.2, 'hips'],
  head: [0, 4.0, -0.3, 'chest'],
  shoulderL: [1.25, 3.5, -0.35, 'chest'],
  armL: [1.6, 3.15, -0.38, 'shoulderL'],
  foreL: [1.75, 2.2, -0.35, 'armL'],
  shoulderR: [-1.25, 3.5, -0.35, 'chest'],
  armR: [-1.6, 3.15, -0.38, 'shoulderR'],
  foreR: [-1.75, 2.2, -0.35, 'armR'],
  legL: [0.75, 1.3, -0.05, 'hips'],
  shinL: [0.8, 0.6, -0.05, 'legL'],
  legR: [-0.75, 1.3, -0.05, 'hips'],
  shinR: [-0.8, 0.6, -0.05, 'legR'],
};
const NAMES = Object.keys(JOINTS);

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Skin weights for a vertex: layered blends between neighbouring parts, so joints bend without tearing. */
export function weightsAt(x, y) {
  const ax = Math.abs(x);
  const s = x > 0 ? 'L' : 'R';
  const mix = (a, b, t) => {
    const out = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) out[k] = (a[k] ?? 0) * (1 - t) + (b[k] ?? 0) * t;
    return out;
  };
  const tChest = smooth(1.95, 2.3, y);
  let w = { hips: 1 - tChest, chest: tChest };
  // Legs: below the skirt's top, away from the middle; the shin below the knee.
  const legness = smooth(0.2, 0.38, ax) * (1 - smooth(1.15, 1.45, y)) * (1 - smooth(1.3, 1.4, ax) * smooth(1.0, 1.1, y));
  const tShin = 1 - smooth(0.5, 0.72, y);
  w = mix(w, { [`leg${s}`]: 1 - tShin, [`shin${s}`]: tShin }, legness);
  // Arms: outside the body, below the pauldron; the forearm and fist below the elbow.
  const armness = smooth(1.18, 1.4, ax) * (1 - smooth(2.95, 3.2, y)) * smooth(0.95, 1.15, y);
  const tFore = 1 - smooth(2.05, 2.35, y);
  w = mix(w, { [`arm${s}`]: 1 - tFore, [`fore${s}`]: tFore }, armness);
  // The pauldron rides the shoulder (but not the horns above it).
  const shoulderness = smooth(0.95, 1.15, ax) * smooth(2.95, 3.2, y) * (1 - smooth(4.15, 4.3, y));
  w = mix(w, { [`shoulder${s}`]: 1 }, shoulderness);
  // The helm and its horns.
  const headness = smooth(3.9, 4.2, y) * Math.max(1 - smooth(0.95, 1.1, ax), smooth(4.2, 4.35, y));
  w = mix(w, { head: 1 }, headness);
  const top = Object.entries(w).filter(([, v]) => v > 1e-3).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = top.reduce((n, [, v]) => n + v, 0);
  return top.map(([k, v]) => [NAMES.indexOf(k), v / sum]);
}

// ---- poses ----
const e = (x = 0, y = 0, z = 0) => [x, y, z];
const lerpPose = (a, b, t) => {
  const out = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (k === 'lift') {
      out.lift = (a.lift ?? 0) + ((b.lift ?? 0) - (a.lift ?? 0)) * t;
      continue;
    }
    const pa = a[k] ?? [0, 0, 0];
    const pb = b[k] ?? [0, 0, 0];
    out[k] = pa.map((v, i) => v + (pb[i] - v) * t);
  }
  return out;
};
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
/** Keyed poses [time, pose] to a pose at t (eased between keys). Keys may carry 'lift' (metres) on hips. */
const keyed = (keys) => (t) => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) return lerpPose(keys[i - 1][1], keys[i][1], ease((t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0])));
  return keys[keys.length - 1][1];
};

// The standing pose its mesh is in: arms hang a little out from the body already.
const REST = {};

const CLIPS = {
  Idle: {
    duration: 4,
    loop: true,
    pose: (t) => {
      const b = Math.sin((t / 4) * Math.PI * 2); // one breath a cycle
      const look = Math.sin((t / 4) * Math.PI * 2 + 0.6);
      return {
        chest: e(-2.5 * b, 0, 0),
        head: e(3 + 2 * b, 9 * look, 0),
        shoulderL: e(0, 0, 2 * b),
        shoulderR: e(0, 0, -2 * b),
        armL: e(3 * look, 0, 2 + 1.5 * b),
        armR: e(-3 * look, 0, -2 - 1.5 * b),
        foreL: e(-10 - 4 * b, 0, 0),
        foreR: e(-10 + 4 * b, 0, 0),
        lift: 0.025 * b,
      };
    },
  },
  Walk: {
    duration: 1.4,
    loop: true,
    pose: (t) => {
      const p = (t / 1.4) * Math.PI * 2; // left leg forward at p = 0
      const sw = Math.sin(p);
      const stomp = Math.abs(Math.cos(p)); // high mid-stride, low on each footfall
      return {
        hips: e(0, 6 * sw, 3 * Math.cos(p)),
        chest: e(6, -9 * sw, -2 * Math.cos(p)),
        head: e(-4, 5 * sw, 0),
        legL: e(-24 * sw, 0, 0),
        legR: e(24 * sw, 0, 0),
        shinL: e(Math.max(0, 34 * Math.sin(p - 1.2)), 0, 0),
        shinR: e(Math.max(0, 34 * Math.sin(p - 1.2 + Math.PI)), 0, 0),
        armL: e(18 * sw, 0, 4),
        armR: e(-18 * sw, 0, -4),
        foreL: e(-14 - 10 * Math.max(0, -sw), 0, 0),
        foreR: e(-14 - 10 * Math.max(0, sw), 0, 0),
        shoulderL: e(5 * sw, 0, 0),
        shoulderR: e(-5 * sw, 0, 0),
        lift: 0.1 * stomp - 0.06,
      };
    },
  },
  Jab: {
    duration: 1.6,
    // 0..0.72 wind-up, 0.72..1.12 strike, 1.12..1.6 settle.
    pose: keyed([
      [0, {}],
      [0.55, { hips: e(0, -18, 0), chest: e(4, -26, 0), head: e(0, 20, 0), armR: e(30, 0, -14), foreR: e(-95, 0, 0), shoulderR: e(10, 0, -8), armL: e(-25, 0, 8), foreL: e(-60, 0, 0), legL: e(-14, 0, 0), legR: e(12, 0, 0), shinR: e(16, 0, 0), lift: -0.12 }],
      [0.72, { hips: e(0, -22, 0), chest: e(4, -30, 0), head: e(0, 24, 0), armR: e(36, 0, -16), foreR: e(-105, 0, 0), shoulderR: e(12, 0, -8), armL: e(-28, 0, 8), foreL: e(-65, 0, 0), legL: e(-16, 0, 0), legR: e(14, 0, 0), shinR: e(18, 0, 0), lift: -0.14 }],
      [0.86, { hips: e(0, 14, 0), chest: e(16, 22, 0), head: e(-8, -16, 0), armR: e(-88, 0, 10), foreR: e(-6, 0, 0), shoulderR: e(-20, 0, 4), armL: e(22, 0, 10), foreL: e(-40, 0, 0), legL: e(-28, 0, 0), legR: e(20, 0, 0), shinR: e(10, 0, 0), lift: -0.08 }],
      [1.12, { hips: e(0, 12, 0), chest: e(14, 20, 0), head: e(-6, -14, 0), armR: e(-84, 0, 8), foreR: e(-10, 0, 0), shoulderR: e(-18, 0, 4), armL: e(20, 0, 10), foreL: e(-40, 0, 0), legL: e(-26, 0, 0), legR: e(18, 0, 0), shinR: e(10, 0, 0), lift: -0.08 }],
      [1.6, {}],
    ]),
  },
  Quake: {
    duration: 2.45,
    // 0..1.1 wind-up, 1.1..1.71 strike, 1.71..2.45 recover.
    pose: keyed([
      [0, {}],
      [0.35, { chest: e(6, 0, 0), legL: e(-10, 0, 0), legR: e(-10, 0, 0), shinL: e(20, 0, 0), shinR: e(20, 0, 0), armL: e(-20, 0, 6), armR: e(-20, 0, -6), foreL: e(-30, 0, 0), foreR: e(-30, 0, 0), lift: -0.18 }],
      [0.95, { chest: e(-20, 0, 0), head: e(-18, 0, 0), armL: e(-168, 0, -12), armR: e(-168, 0, 12), foreL: e(-28, 0, 0), foreR: e(-28, 0, 0), shoulderL: e(-25, 0, 10), shoulderR: e(-25, 0, -10), legL: e(4, 0, 0), legR: e(4, 0, 0), lift: 0.16 }],
      [1.1, { chest: e(-24, 0, 0), head: e(-20, 0, 0), armL: e(-172, 0, -12), armR: e(-172, 0, 12), foreL: e(-30, 0, 0), foreR: e(-30, 0, 0), shoulderL: e(-28, 0, 10), shoulderR: e(-28, 0, -10), legL: e(4, 0, 0), legR: e(4, 0, 0), lift: 0.2 }],
      [1.3, { hips: e(18, 0, 0), chest: e(38, 0, 0), head: e(10, 0, 0), armL: e(-58, 0, -6), armR: e(-58, 0, 6), foreL: e(-8, 0, 0), foreR: e(-8, 0, 0), shoulderL: e(-6, 0, 0), shoulderR: e(-6, 0, 0), legL: e(-40, 0, 0), legR: e(-40, 0, 0), shinL: e(52, 0, 0), shinR: e(52, 0, 0), lift: -0.42 }],
      [1.71, { hips: e(16, 0, 0), chest: e(36, 0, 0), head: e(8, 0, 0), armL: e(-56, 0, -6), armR: e(-56, 0, 6), foreL: e(-10, 0, 0), foreR: e(-10, 0, 0), legL: e(-38, 0, 0), legR: e(-38, 0, 0), shinL: e(50, 0, 0), shinR: e(50, 0, 0), lift: -0.4 }],
      [2.45, {}],
    ]),
  },
  Guard: {
    duration: 1,
    pose: keyed([
      [0, {}],
      [0.25, { chest: e(8, 0, 0), head: e(10, 0, 0), armL: e(-48, -20, -18), armR: e(-48, 20, 18), foreL: e(-95, 0, 0), foreR: e(-95, 0, 0), shoulderL: e(-10, 0, 0), shoulderR: e(-10, 0, 0), legL: e(-8, 0, 0), legR: e(10, 0, 0), shinL: e(14, 0, 0), shinR: e(14, 0, 0), lift: -0.12 }],
      [1, { chest: e(9, 0, 0), head: e(11, 0, 0), armL: e(-50, -20, -18), armR: e(-50, 20, 18), foreL: e(-96, 0, 0), foreR: e(-96, 0, 0), shoulderL: e(-10, 0, 0), shoulderR: e(-10, 0, 0), legL: e(-8, 0, 0), legR: e(10, 0, 0), shinL: e(14, 0, 0), shinR: e(14, 0, 0), lift: -0.12 }],
    ]),
  },
  Stagger: {
    duration: 0.8,
    pose: keyed([
      [0, {}],
      [0.12, { chest: e(-22, 8, 4), head: e(-26, -10, 0), armL: e(14, 0, 30), armR: e(14, 0, -24), foreL: e(-20, 0, 0), foreR: e(-30, 0, 0), legL: e(10, 0, 0), legR: e(-6, 0, 0), shinR: e(10, 0, 0), lift: 0.04 }],
      [0.4, { chest: e(-10, 4, 2), head: e(-8, -6, 0), armL: e(6, 0, 14), armR: e(6, 0, -12), foreL: e(-14, 0, 0), foreR: e(-18, 0, 0), legL: e(4, 0, 0), legR: e(-4, 0, 0) }],
      [0.8, {}],
    ]),
  },
  Death: {
    duration: 2,
    pose: keyed([
      [0, {}],
      [0.25, { chest: e(-18, 10, 0), head: e(-25, 0, 0), armL: e(10, 0, 25), armR: e(10, 0, -25), foreL: e(-10, 0, 0), foreR: e(-10, 0, 0) }],
      [0.8, { hips: e(10, 0, 0), chest: e(10, 6, 0), head: e(20, 0, 0), legL: e(-80, 0, 0), legR: e(-80, 0, 0), shinL: e(110, 0, 0), shinR: e(110, 0, 0), armL: e(-10, 0, 10), armR: e(-10, 0, -10), foreL: e(-30, 0, 0), foreR: e(-30, 0, 0), lift: -0.75 }],
      [1.4, { hips: e(78, 0, 0), chest: e(12, 0, 0), head: e(25, 0, 0), legL: e(-90, 0, 0), legR: e(-90, 0, 0), shinL: e(105, 0, 0), shinR: e(105, 0, 0), armL: e(-60, 0, 30), armR: e(-60, 0, -30), foreL: e(-20, 0, 0), foreR: e(-20, 0, 0), lift: -0.9 }],
      [2, { hips: e(84, 0, 0), chest: e(6, 0, 0), head: e(20, 0, 0), legL: e(-82, 0, 0), legR: e(-82, 0, 0), shinL: e(96, 0, 0), shinR: e(96, 0, 0), armL: e(-75, 0, 40), armR: e(-75, 0, -40), foreL: e(-10, 0, 0), foreR: e(-10, 0, 0), lift: -0.95 }],
    ]),
  },
};

const FPS = 30;
const DEG = Math.PI / 180;
const q = new THREE.Quaternion();
const eu = new THREE.Euler();

/**
 * Rig a glTF-transform document holding the Sentinel's still mesh (one or more primitives, in the model's frame):
 * adds the skeleton, the skin weights and the clips. Returns the clip names.
 */
export function rigSentinel(doc) {
  const root = doc.getRoot();
  const buffer = root.listBuffers()[0];
  const scene = root.listScenes()[0];
  // Bones: each placed relative to its parent.
  const nodes = {};
  for (const [name, [x, y, z, parent]] of Object.entries(JOINTS)) {
    const p = parent ? JOINTS[parent] : [0, 0, 0];
    nodes[name] = doc.createNode(name).setTranslation([x - p[0], y - p[1], z - p[2]]);
    if (parent) nodes[parent].addChild(nodes[name]);
  }
  scene.addChild(nodes.root);
  const ibm = new Float32Array(NAMES.length * 16);
  NAMES.forEach((n, i) => {
    const [x, y, z] = JOINTS[n];
    ibm.set(new THREE.Matrix4().makeTranslation(-x, -y, -z).elements, i * 16);
  });
  const skin = doc.createSkin('sentinel').setSkeleton(nodes.root).setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibm).setBuffer(buffer));
  for (const n of NAMES) skin.addJoint(nodes[n]);
  // Weights for every vertex, and the mesh nodes bound to the skin.
  for (const node of scene.listChildren()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    node.setSkin(skin);
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      const n = pos.getCount();
      const joints = new Uint16Array(n * 4);
      const weights = new Float32Array(n * 4);
      const v = [0, 0, 0];
      for (let i = 0; i < n; i++) {
        pos.getElement(i, v);
        weightsAt(v[0], v[1]).forEach(([j, w], k) => {
          joints[i * 4 + k] = j;
          weights[i * 4 + k] = w;
        });
      }
      prim.setAttribute('JOINTS_0', doc.createAccessor().setType('VEC4').setArray(joints).setBuffer(buffer));
      prim.setAttribute('WEIGHTS_0', doc.createAccessor().setType('VEC4').setArray(weights).setBuffer(buffer));
    }
  }
  // Clips, sampled at 30 fps (resample() thins the keys afterwards).
  for (const [name, clip] of Object.entries(CLIPS)) {
    const anim = doc.createAnimation(name);
    const frames = Math.round(clip.duration * FPS) + 1;
    const times = new Float32Array(frames);
    const poses = [];
    for (let f = 0; f < frames; f++) {
      times[f] = Math.min(clip.duration, f / FPS);
      // A loop ends where it began.
      poses.push(clip.pose(clip.loop && f === frames - 1 ? 0 : times[f]));
    }
    const input = doc.createAccessor().setType('SCALAR').setArray(times).setBuffer(buffer);
    for (const bone of NAMES) {
      if (bone === 'root') continue;
      const rot = new Float32Array(frames * 4);
      poses.forEach((pose, f) => {
        const [x, y, z] = pose[bone] ?? REST[bone] ?? [0, 0, 0];
        q.setFromEuler(eu.set(x * DEG, y * DEG, z * DEG, 'YXZ'));
        rot.set([q.x, q.y, q.z, q.w], f * 4);
      });
      const s = doc.createAnimationSampler().setInput(input).setOutput(doc.createAccessor().setType('VEC4').setArray(rot).setBuffer(buffer)).setInterpolation('LINEAR');
      anim.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(nodes[bone]).setTargetPath('rotation').setSampler(s));
    }
    // The hips carry the bob (and the fall).
    const tr = new Float32Array(frames * 3);
    const [hx, hy, hz] = JOINTS.hips;
    poses.forEach((pose, f) => tr.set([hx, hy + (pose.lift ?? 0), hz], f * 3));
    const s = doc.createAnimationSampler().setInput(input).setOutput(doc.createAccessor().setType('VEC3').setArray(tr).setBuffer(buffer)).setInterpolation('LINEAR');
    anim.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(nodes.hips).setTargetPath('translation').setSampler(s));
  }
  return Object.keys(CLIPS);
}
