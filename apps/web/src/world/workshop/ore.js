// Vendored from the Model Workshop (ore.js, ORE_VERSION 2) for the frontier deposits (stage 2). It reads
// frontierResources.js, the workshop's current resource catalogue (82 resources), so the older resources.js
// the equipment generator uses stays as it is (its update is stage 8).
// Resource deposits and raw specimens, generated from the resource catalogue (resources.js).
//
// generateResourceNode(spec) -> THREE.Group: a low-poly deposit in the game's rock style. A host
// rock cluster (rounded, blocky, crag, layered strata, open geode or basalt columns) is mottled with
// vertex colour, carries narrow veins inlaid onto its own facets, embedded mineral nuggets, and
// crystal growths rooted on the actual rock surface (ray-cast). Every choice is seeded, so the same
// spec always builds the same node. Root userData.resourceNode carries the resource id, palette,
// bounds and suggested harvest yields, so a node mined in the world can seed a smithing recipe.
//
// generateSpecimen(id, seed) -> THREE.Group: the refined ingredient (ingots, splinters, crystals or a
// flux vial) for inventories and the forge bench.
import * as THREE from 'three';
import { RESOURCES, resourceGenome, hashSeed, rng } from './frontierResources.js';

export const ORE_VERSION = 2;
export const NODE_FORMS = { auto: 'Material-led', round: 'Rounded boulder', block: 'Blocky outcrop', crag: 'Jagged crag', strata: 'Layered stone', geode: 'Open geode', columns: 'Basalt columns' };
export const GROWTHS = { auto: 'Material-led', prism: 'Prisms', needle: 'Needles', plates: 'Blade plates', ore: 'Ore nodules' };

export function normalizeNodeSpec(raw = {}) {
  raw = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const num = (v, d, a, b) => (Number.isFinite(Number(v)) ? THREE.MathUtils.clamp(Number(v), a, b) : d);
  return {
    resource: RESOURCES[raw.resource] ? raw.resource : 'emberhold_iron',
    seed: String(raw.seed ?? 'ORE-1').slice(0, 80),
    form: NODE_FORMS[raw.form] ? raw.form : 'auto',
    growth: GROWTHS[raw.growth] ? raw.growth : 'auto',
    size: num(raw.size, 1, 0.25, 3),
    richness: num(raw.richness, 0.65, 0, 1),
    weathering: num(raw.weathering, 0.5, 0, 1),
    hue: num(raw.hue, 0, -0.18, 0.18),
    // Optional grade 0..1: slides the deposit along the resource's palette ramp (null keeps the classic look).
    grade: raw.grade === undefined || raw.grade === null ? null : num(raw.grade, 0.5, 0, 1),
  };
}

/**
 * A resource's gradient palette: five stops from its host rock through its own colour to its brightest growth,
 * with a gentle seeded hue drift, so deposits of one resource cascade through related colours by grade.
 */
export function resourcePalette(id) {
  const def = RESOURCES[id] ?? RESOURCES.emberhold_iron;
  const p = def.node;
  const drift = ((hashSeed(`${id}|palette`) % 1000) / 1000 - 0.5) * 0.08;
  const stops = [p[1], p[2], def.color, def.edge, p[3]].map((h, i) => {
    const c = new THREE.Color(h);
    const hsl = {};
    c.getHSL(hsl);
    return c.setHSL((hsl.h + drift * (i - 2) * 0.5 + 1) % 1, hsl.s, hsl.l);
  });
  return stops.map((c) => `#${c.getHexString()}`);
}
export function paletteAt(id, t) {
  const stops = resourcePalette(id).map((h) => new THREE.Color(h));
  const x = THREE.MathUtils.clamp(t, 0, 1) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  return stops[i].clone().lerp(stops[i + 1], x - i);
}

export function nodeProfile(id) {
  const p = (RESOURCES[id] ?? RESOURCES.emberhold_iron).node;
  return { form: p[0], host: p[1], vein: p[2], growth: p[3], growthType: p[4] };
}

const noise = (x, y, z, s) => Math.sin(x * 9.13 + y * 5.47 + z * 7.73 + s) * Math.sin(x * 3.1 - y * 8.3 + z * 4.7 + s * 0.37);
function tinted(hex, hue, dl = 0) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  return c.setHSL((hsl.h + hue + 1) % 1, hsl.s, THREE.MathUtils.clamp(hsl.l + dl, 0.05, 0.9));
}

export function generateResourceNode(raw = {}) {
  const spec = normalizeNodeSpec(raw);
  const profile = nodeProfile(spec.resource);
  const genome = resourceGenome(spec.resource, spec.seed);
  const r = rng(`${spec.resource}|${spec.seed}|${spec.form}|node`);
  const seed = hashSeed(`${spec.resource}|${spec.seed}`) % 10000;
  const root = new THREE.Group();
  root.name = `Node_${spec.resource}_${hashSeed(spec.seed).toString(36)}`;
  const form = spec.form === 'auto' ? profile.form : spec.form;
  const growthType = spec.growth === 'auto' ? profile.growthType : spec.growth;
  const hue = spec.hue + (r() - 0.5) * 0.03;
  const host = tinted(profile.host, hue, (r() - 0.5) * 0.04);
  let vein = tinted(profile.vein, hue);
  let growth = tinted(profile.growth, hue);
  let inclusion = tinted(genome.color, hue);
  if (spec.grade !== null) {
    // Graded deposits: lean, dull seams at 0, rich bright seams at 1, all on the resource's own ramp.
    const g = spec.grade;
    vein = paletteAt(spec.resource, 0.2 + g * 0.45);
    growth = paletteAt(spec.resource, 0.5 + g * 0.5);
    inclusion = paletteAt(spec.resource, 0.35 + g * 0.4);
    host.lerp(paletteAt(spec.resource, 0.1), 0.25);
  }
  const phase = r() * 6.28;
  const light = genome.traits.light;
  const metal = genome.role === 'metal';

  const hostMat = new THREE.MeshStandardMaterial({ name: `rock_${spec.resource}`, color: 0xffffff, vertexColors: true, roughness: 0.68 + spec.weathering * 0.3, metalness: metal ? 0.14 : 0.03, flatShading: true });
  const growthMat = new THREE.MeshStandardMaterial({ name: `growth_${spec.resource}`, color: growth, metalness: metal ? 0.38 : 0.15, roughness: 0.16 + spec.weathering * 0.18, emissive: growth, emissiveIntensity: 0.1 + light * 0.6, flatShading: true });
  const nuggetMat = new THREE.MeshStandardMaterial({ name: `inclusion_${spec.resource}`, color: inclusion, metalness: metal ? 0.75 : 0.2, roughness: 0.34, emissive: vein, emissiveIntensity: light * 0.12, flatShading: true });
  const veinMat = new THREE.MeshStandardMaterial({ name: `vein_${spec.resource}`, color: vein, metalness: 0.35, roughness: 0.45, emissive: vein, emissiveIntensity: 0.05 + light * 0.25, flatShading: true });
  const mottling = 1.8 + r() * 2.5;
  const frequency = 3 + r() * 3;
  const hosts = [];

  function paint(geo, index) {
    const p = geo.attributes.position;
    const colors = [];
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const n = noise(x * mottling, y * mottling, z * mottling, seed + index);
      const spot = noise(x * 7, y * 8, z * 7, seed * 0.31) > 0.65 - spec.richness * 0.18;
      c.copy(host);
      if (spot) c.lerp(inclusion, 0.6);
      else c.multiplyScalar(0.84 + n * (0.12 + spec.weathering * 0.15));
      // Weathered tops are a touch lighter, roots darker.
      c.multiplyScalar(0.92 + THREE.MathUtils.clamp(y, -0.5, 0.8) * 0.12);
      colors.push(Math.min(1, c.r), Math.min(1, c.g), Math.min(1, c.b));
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }

  // Narrow mineral bands clipped onto the rock's own triangles (so veins follow the facets).
  function inlayVeins(geo) {
    const pos = geo.attributes.position;
    const ix = geo.index;
    const out = [];
    const width = 0.03 + spec.richness * 0.03;
    const fields = [(p) => Math.sin(p.x * frequency + p.y * 2.6 + Math.sin(p.z * 5 + phase) * 0.8 + phase), (p) => Math.sin(p.z * 5.1 - p.y * 2.3 + Math.sin(p.x * 6 + phase) * 0.45)];
    if (spec.richness < 0.35) fields.pop();
    const clip = (poly, t, above) => {
      const res = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const ia = above ? a.v >= t : a.v <= t;
        const ib = above ? b.v >= t : b.v <= t;
        if (ia) res.push(a);
        if (ia !== ib) res.push({ p: a.p.clone().lerp(b.p, (t - a.v) / (b.v - a.v)), v: t });
      }
      return res;
    };
    const n = ix ? ix.count : pos.count;
    for (let i = 0; i < n; i += 3) {
      const tri = [0, 1, 2].map((j) => new THREE.Vector3().fromBufferAttribute(pos, ix ? ix.getX(i + j) : i + j));
      const normal = tri[1].clone().sub(tri[0]).cross(tri[2].clone().sub(tri[0])).normalize();
      for (const f of fields) {
        let poly = tri.map((p) => ({ p, v: f(p) }));
        poly = clip(clip(poly, -width, true), width, false);
        for (let j = 1; j < poly.length - 1; j++)
          for (const pt of [poly[0], poly[j], poly[j + 1]]) {
            const q = pt.p.clone().addScaledVector(normal, 0.003);
            out.push(q.x, q.y, q.z);
          }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, veinMat);
    m.name = 'inlaid_veins';
    return m;
  }

  function makeHost(index, x, z, scale) {
    let geo;
    if (form === 'block') geo = new THREE.BoxGeometry(1.6, 1.25, 1.45, 3, 3, 3);
    else if (form === 'columns') geo = new THREE.CylinderGeometry(0.62 + r() * 0.1, 0.8, 1.5 + r() * 0.5, 6, 3);
    else if (form === 'strata') geo = new THREE.CylinderGeometry(0.88, 0.98, 0.85, 8, 4);
    else geo = new THREE.IcosahedronGeometry(1, index === 0 ? 2 : 1);
    if (geo.index) geo = geo.toNonIndexed();
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let px = p.getX(i);
      let py = p.getY(i);
      let pz = p.getZ(i);
      const n = noise(px * 1.7, py * 1.7, pz * 1.7, seed + index * 3);
      const f = 1 + n * (form === 'crag' ? 0.26 : 0.1 + spec.weathering * 0.08);
      if (form === 'block') {
        const nn = new THREE.Vector3(px, py, pz).normalize();
        px = px * 0.86 + nn.x * 0.14;
        py = py * 0.86 + nn.y * 0.14;
        pz = pz * 0.86 + nn.z * 0.14;
      }
      if (form === 'strata') {
        const layer = Math.sin(py * 18 + phase) * 0.07;
        px += layer;
        pz += layer * 0.7;
      }
      if (form === 'columns') {
        // Hexagonal column tops step down to one side.
        if (py > 0.3) py += Math.sin(Math.atan2(pz, px) + phase) * 0.12;
      }
      p.setXYZ(i, px * f, Math.max(-0.62, py * f), pz * f);
    }
    if (form === 'geode' && index === 0) {
      // Break the front open to show the crystal-lined interior.
      const out = [];
      for (let i = 0; i < p.count; i += 3) {
        const cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
        const cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
        if (cz > 0.3 && cy > 0.02) continue;
        for (let j = 0; j < 3; j++) out.push(p.getX(i + j), p.getY(i + j), p.getZ(i + j));
      }
      geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
    }
    geo.computeVertexNormals();
    paint(geo, index);
    const mesh = new THREE.Mesh(geo, hostMat);
    mesh.name = `host_${form}_${index}`;
    mesh.scale.set(scale * (0.85 + r() * 0.3), scale * (form === 'columns' ? 0.9 + r() * 0.3 : 0.62 + r() * 0.3), scale * (0.8 + r() * 0.35));
    geo.computeBoundingBox();
    mesh.position.set(x, -geo.boundingBox.min.y * mesh.scale.y - 0.04 * scale, z);
    mesh.rotation.y = r() * 6.28;
    if (form === 'geode' && index === 0) mesh.material = hostMat.clone();
    if (form === 'geode' && index === 0) mesh.material.side = THREE.DoubleSide;
    mesh.add(inlayVeins(geo));
    root.add(mesh);
    hosts.push(mesh);
    return mesh;
  }

  const count = form === 'columns' ? 3 + Math.floor(r() * 3) : form === 'strata' ? 3 : 3 + Math.floor(r() * 3);
  makeHost(0, 0, 0, 0.72 + r() * 0.18);
  for (let i = 1; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + r() * 0.6;
    const s = form === 'columns' ? 0.35 + r() * 0.3 : 0.2 + r() * 0.27;
    makeHost(i, Math.cos(a) * (0.5 + r() * 0.25), Math.sin(a) * (0.42 + r() * 0.25), s);
  }
  if (form === 'geode') {
    const inner = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), new THREE.MeshStandardMaterial({ name: 'geode_matrix', color: vein.clone().multiplyScalar(0.3), roughness: 0.7, flatShading: true }));
    inner.position.set(0, 0.36, -0.02);
    root.add(inner);
  }
  root.updateMatrixWorld(true);

  // Crystal growths: ray-cast to the real surface, lean between the face normal and up.
  const ray = new THREE.Raycaster();
  const up = new THREE.Vector3(0, 1, 0);
  const nmat = new THREE.Matrix3();
  function surfacePoint(mesh, frontBias = 0) {
    const a = r() * Math.PI * 2;
    const y = 0.15 + r() * 0.85;
    const d = new THREE.Vector3(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y) + frontBias).normalize();
    const c = mesh.getWorldPosition(new THREE.Vector3());
    ray.set(c.clone().addScaledVector(d, 4), d.clone().negate());
    const hit = ray.intersectObject(mesh, false)[0];
    if (!hit) return null;
    return { point: hit.point, normal: hit.face.normal.clone().applyMatrix3(nmat.getNormalMatrix(mesh.matrixWorld)).normalize() };
  }
  const sites = 3 + Math.floor(spec.richness * 9 + r() * 3);
  let crystals = 0;
  for (let s = 0; s < sites; s++) {
    const mesh = hosts[r() < 0.72 ? 0 : 1 + Math.floor(r() * (hosts.length - 1))];
    const hit = surfacePoint(mesh, form === 'geode' && mesh === hosts[0] ? 0.6 : 0);
    if (!hit) continue;
    const per = growthType === 'ore' ? 1 : 1 + Math.floor(r() * 3);
    for (let k = 0; k < per; k++) {
      const len = (0.12 + r() * 0.38) * (growthType === 'needle' ? 1.3 : 1) * (k ? 0.65 : 1);
      const rad = (0.025 + r() * 0.05) * (growthType === 'needle' ? 0.6 : 1) * (k ? 0.75 : 1);
      const dir = hit.normal.clone().lerp(up, 0.35).add(new THREE.Vector3((r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5).multiplyScalar(k ? 1 : 0.3)).normalize();
      let geo;
      if (growthType === 'ore') {
        geo = new THREE.IcosahedronGeometry(rad * 1.6, 0);
        geo.scale(1, 1.2 + r() * 0.8, 1);
        geo.translate(0, rad * 0.7, 0);
      } else if (growthType === 'plates') {
        geo = new THREE.ConeGeometry(rad * 1.7, len, 4, 1);
        geo.scale(1, 1, 0.32);
        geo.translate(0, len * 0.47, 0);
      } else {
        // Prism: hexagonal-ish body with a pointed termination.
        const sides = growthType === 'needle' ? 4 : genome.facets;
        geo = new THREE.CylinderGeometry(0.001, rad, len, sides, 1);
        if (growthType === 'prism') {
          const body = new THREE.CylinderGeometry(rad, rad * 0.92, len * 0.7, sides, 1);
          body.translate(0, -len * 0.15, 0);
          const tip = new THREE.ConeGeometry(rad, len * 0.3, sides, 1);
          tip.translate(0, len * 0.35, 0);
          geo = mergeSimple([body, tip]);
        }
        geo.translate(0, len * 0.47, 0);
      }
      const m = new THREE.Mesh(geo, growthMat);
      m.name = `growth_${growthType}`;
      m.position.copy(hit.point).addScaledVector(dir, -0.02);
      m.quaternion.setFromUnitVectors(up, dir);
      m.rotateY(r() * 6.28);
      root.add(m);
      crystals++;
    }
  }
  for (let i = 0; i < 3 + Math.floor(spec.richness * 7); i++) {
    const hit = surfacePoint(hosts[Math.floor(r() * hosts.length)]);
    if (!hit) continue;
    const rad = 0.025 + r() * 0.045;
    const nug = new THREE.Mesh(new THREE.IcosahedronGeometry(rad, 0), nuggetMat);
    nug.name = 'embedded_mineral';
    nug.position.copy(hit.point).addScaledVector(hit.normal, -rad * 0.35);
    root.add(nug);
  }
  // Scattered pebbles to sit the node into the ground.
  for (let i = 0; i < 4 + Math.floor(r() * 4); i++) {
    const a = r() * Math.PI * 2;
    const d = 0.75 + r() * 0.4;
    const peb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05 + r() * 0.07, 0), hostMat);
    const g = peb.geometry.index ? peb.geometry.toNonIndexed() : peb.geometry;
    g.computeVertexNormals();
    paint(g, 90 + i);
    peb.geometry = g;
    peb.position.set(Math.cos(a) * d, 0.02, Math.sin(a) * d);
    peb.rotation.set(r() * 3, r() * 3, r() * 3);
    peb.name = 'pebble';
    root.add(peb);
  }
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  // Ground centre at the origin, then size.
  root.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(root);
  const c = box.getCenter(new THREE.Vector3());
  for (const ch of root.children) {
    ch.position.x -= c.x;
    ch.position.z -= c.z;
    ch.position.y -= Math.max(0, box.min.y);
  }
  const vs = 0.88 + r() * 0.24;
  root.scale.setScalar(spec.size * vs);
  root.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(root);
  let triangles = 0;
  root.traverse((o) => o.isMesh && (triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3));
  root.userData = {
    resourceNode: {
      version: ORE_VERSION,
      spec,
      resourceId: spec.resource,
      resourceName: genome.name,
      role: genome.role,
      game: RESOURCES[spec.resource].game ?? null,
      form,
      growthType,
      units: 'metres',
      origin: 'ground centre',
      palette: { host: `#${host.getHexString()}`, vein: `#${vein.getHexString()}`, growth: `#${growth.getHexString()}`, inclusion: `#${inclusion.getHexString()}` },
      bounds: { min: box.min.toArray(), max: box.max.toArray() },
      triangles: Math.round(triangles),
      growths: crystals,
      harvest: { resourceId: spec.resource, role: genome.role, minYield: 1 + Math.floor(spec.richness * 2), maxYield: 3 + Math.floor(spec.richness * 8), recipeResourceSeed: spec.seed },
    },
  };
  return root;
}

function mergeSimple(geos) {
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const pos = [];
  for (const g of parts) pos.push(...g.attributes.position.array);
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.computeVertexNormals();
  return out;
}

export function nodeVariations(raw, count = 8) {
  const spec = normalizeNodeSpec(raw);
  const base = spec.seed.replace(/-V\d+$/, '').slice(0, 74);
  return Array.from({ length: Math.max(1, Math.min(16, Math.floor(count))) }, (_, i) => ({ ...spec, seed: `${base}-V${String(i + 1).padStart(2, '0')}` }));
}

/** The refined ingredient: ingots (core stock), splinters (shards), a crystal cluster, or a flux vial (infusion). */
export function generateSpecimen(id, seed = 'GENESIS') {
  const g0 = resourceGenome(id, seed);
  const def = RESOURCES[id] ?? RESOURCES.emberhold_iron;
  const r = rng(`${id}|${seed}|specimen`);
  const g = new THREE.Group();
  g.name = `Specimen_${id}`;
  const organic = (def.traits.organic ?? 0) > 0.6;
  const body = new THREE.MeshStandardMaterial({ name: `${id}_stock`, color: g0.color, metalness: organic ? 0.02 : def.role === 'metal' ? 0.78 : 0.25, roughness: organic ? 0.85 : g0.roughness, emissive: def.edge, emissiveIntensity: def.role === 'metal' ? 0.02 : g0.traits.light * 0.55, flatShading: def.role !== 'metal' || organic });
  const add = (geo, mat = body) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  if (def.role === 'metal' && organic) {
    for (let i = 0; i < 3; i++) {
      const m = add(new THREE.CylinderGeometry(0.045 + r() * 0.015, 0.055 + r() * 0.015, 0.42 + r() * 0.12, 9));
      m.rotation.z = Math.PI / 2;
      m.rotation.y = (r() - 0.5) * 0.3;
      m.position.set((r() - 0.5) * 0.04, 0.05 + i * 0.085 - (i === 2 ? 0.02 : 0), (i - 1) * 0.1 + (i === 2 ? 0.05 : 0));
    }
  } else if (def.role === 'metal') {
    // Two cast ingots stacked crosswise (trapezoid bars).
    const ingot = () => {
      const s = new THREE.Shape([new THREE.Vector2(-0.12, 0), new THREE.Vector2(0.12, 0), new THREE.Vector2(0.1, 0.055), new THREE.Vector2(-0.1, 0.055)]);
      const geo = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1 });
      geo.translate(0, 0, -0.035);
      return geo;
    };
    const a = add(ingot());
    a.position.set(-0.02, 0, -0.045);
    const b = add(ingot());
    b.position.set(0.02, 0, 0.045);
    const c = add(ingot());
    c.position.set(0, 0.068, 0);
    c.rotation.y = Math.PI / 2 + (r() - 0.5) * 0.3;
  } else if (def.role === 'infusion') {
    // Glass vial with glowing contents and a brass stopper.
    const glass = new THREE.MeshStandardMaterial({ name: 'vial_glass', color: '#dfeff4', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.32 });
    const liquid = new THREE.MeshStandardMaterial({ name: `${id}_liquid`, color: g0.color, emissive: def.edge, emissiveIntensity: 0.35 + g0.traits.light * 0.6, roughness: 0.2 });
    const brass = new THREE.MeshStandardMaterial({ name: 'stopper_brass', color: '#b08d3c', metalness: 0.85, roughness: 0.35 });
    const flask = new THREE.LatheGeometry([[0, 0], [0.09, 0.005], [0.11, 0.06], [0.1, 0.14], [0.04, 0.2], [0.035, 0.27], [0.042, 0.28]].map(([x, y]) => new THREE.Vector2(x, y)), 18);
    add(flask, glass);
    add(new THREE.LatheGeometry([[0, 0.006], [0.085, 0.01], [0.103, 0.06], [0.095, 0.12], [0, 0.125]].map(([x, y]) => new THREE.Vector2(x, y)), 18), liquid);
    const stop = add(new THREE.CylinderGeometry(0.04, 0.034, 0.05, 10), brass);
    stop.position.y = 0.295;
  } else {
    const n = def.role === 'crystal' ? 5 + Math.floor(r() * 3) : 6 + Math.floor(r() * 4);
    const base = add(new THREE.IcosahedronGeometry(0.11, 0), new THREE.MeshStandardMaterial({ name: 'matrix', color: new THREE.Color(def.node[1]), roughness: 0.85, flatShading: true }));
    base.scale.set(1.3, 0.5, 1.1);
    base.position.y = 0.04;
    for (let i = 0; i < n; i++) {
      const len = def.role === 'crystal' ? 0.16 + r() * 0.2 : 0.12 + r() * 0.22;
      const rad = def.role === 'crystal' ? 0.03 + r() * 0.025 : 0.012 + r() * 0.014;
      const geo = new THREE.CylinderGeometry(0.002, rad, len, def.role === 'crystal' ? g0.facets : 4, 1);
      geo.translate(0, len / 2, 0);
      const m = add(geo);
      m.position.set((r() - 0.5) * 0.12, 0.05, (r() - 0.5) * 0.1);
      m.rotation.set((r() - 0.5) * 0.9, r() * 6.28, (r() - 0.5) * 0.9);
    }
  }
  g.userData = { resourceSpecimen: { resourceId: id, name: def.name, role: def.role, seed: String(seed), game: def.game ?? null } };
  return g;
}
