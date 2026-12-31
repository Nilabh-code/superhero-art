// 3D theme scenes for the superhero site.
//
//   light theme -> Iron Man's workshop (bright lab, armor on the assembly stand)
//   dark  theme -> Doom's citadel (dark hall, techno-organic energy, embers)
//
// Both scenes render into fixed canvases gated by [data-theme]. The gating is
// CLASS-based on purpose: fx/capture.js swaps live canvases for <img>
// snapshots that carry the canvas className, so the per-theme opacity rules
// keep working inside the venom capture. Renderers use
// preserveDrawingBuffer so capturePage's toDataURL() can snapshot either
// scene at any time; the hidden scene keeps its last rendered frame, so both
// theme captures stay valid.
//
// The workshop hero is a real glTF model (models/iron_man.glb, fan art — the
// character belongs to its rights holder). It loads async; until it lands the
// scene shows a primitive-built placeholder suit, so the venom capture can
// never snapshot an empty stand.

import * as THREE from "./lib/three.module.js";
import { GLTFLoader } from "./lib/GLTFLoader.js";
import { MeshoptDecoder } from "./lib/meshopt_decoder.module.js";

const DPR_CAP = 1.25;

/* ---------------- shared helpers ---------------- */

function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function glowTexture(r, g, b) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d");
  const grad = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
  grad.addColorStop(0.4, `rgba(${r},${g},${b},0.45)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = grad;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const TEX = {
  warm: glowTexture(255, 214, 140),
  cyan: glowTexture(120, 225, 255),
  green: glowTexture(110, 255, 140),
  red: glowTexture(255, 90, 70),
  orange: glowTexture(255, 140, 60),
};

function glowSprite(tex, scale, opacity) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex, blending: THREE.AdditiveBlending, depthWrite: false,
    transparent: true, opacity: opacity == null ? 0.9 : opacity,
  }));
  s.scale.setScalar(scale);
  return s;
}

function std(color, metalness, roughness, extra) {
  return new THREE.MeshStandardMaterial(
    Object.assign({ color, metalness, roughness }, extra || {}));
}

// tiny gradient environment so metals have something to reflect
function makeEnv(renderer, top, bottom) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = new THREE.Scene();
  const mk = (c, y, rx) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(24, 24),
      new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
    m.position.y = y;
    m.rotation.x = rx;
    return m;
  };
  env.add(mk(top, 9, Math.PI / 2), mk(bottom, -3, -Math.PI / 2));
  const tex = pmrem.fromScene(env, 0.05).texture;
  pmrem.dispose();
  return tex;
}

function particleField(count, bounds, tex, size, opacity) {
  const pos = new Float32Array(count * 3);
  const base = new Float32Array(count * 3);
  const seed = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    base[i3] = (Math.random() - 0.5) * bounds.x;
    base[i3 + 1] = Math.random() * bounds.y;
    base[i3 + 2] = (Math.random() - 0.5) * bounds.z;
    seed[i3] = Math.random() * Math.PI * 2;     // sway phase
    seed[i3 + 1] = 0.4 + Math.random() * 0.9;   // rise speed factor
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    size, map: tex, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return { pts, pos, base, seed, geo, count, bounds };
}

// deterministic rise + sway, wraps at the top — pure function of t
function driftField(f, t, rise) {
  const { pos, base, seed, geo, count, bounds } = f;
  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    pos[i3] = base[i3] + Math.sin(t * 0.55 + seed[i3]) * 0.22;
    pos[i3 + 1] = (base[i3 + 1] + t * rise * seed[i3 + 1]) % bounds.y;
    pos[i3 + 2] = base[i3 + 2];
  }
  geo.attributes.position.needsUpdate = true;
}

function loadGLB(url) {
  return new Promise((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load(url, (g) => resolve(g.scene), undefined, reject);
  });
}

/* ---------------- light theme: Iron Man's workshop ---------------- */

// Primitive placeholder suit — stands in until the real model loads, and is
// the permanent fallback if the GLB fetch fails. Local coords, ~2.9 units tall.
function buildPlaceholderSuit() {
  const armor = new THREE.Group();
  const red = std(0xa81a1a, 0.7, 0.32);
  const gold = std(0xd9a520, 0.75, 0.28);
  const darkM = std(0x2a2622, 0.6, 0.5);

  const standBase = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.72, 0.12, 12), darkM);
  standBase.position.y = 0.06;
  armor.add(standBase);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 8), darkM);
  pole.position.y = 0.35;
  armor.add(pole);

  for (const s of [-1, 1]) {
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.13, 0.42), gold);
    boot.position.set(s * 0.17, 0.66, 0.05);
    armor.add(boot);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.5, 8), red);
    shin.position.set(s * 0.17, 0.98, 0);
    armor.add(shin);
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), gold);
    knee.position.set(s * 0.17, 1.24, 0);
    armor.add(knee);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.12, 0.46, 8), red);
    thigh.position.set(s * 0.16, 1.5, 0);
    armor.add(thigh);
  }

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.26), red);
  pelvis.position.y = 1.82;
  armor.add(pelvis);
  const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.16, 10), gold);
  abdomen.position.y = 2.0;
  armor.add(abdomen);
  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.55, 10), red);
  chest.position.y = 2.35;
  armor.add(chest);

  // arc reactor
  const reactor = new THREE.Mesh(new THREE.CircleGeometry(0.085, 16),
    new THREE.MeshBasicMaterial({ color: 0xbfefff }));
  reactor.position.set(0, 2.38, 0.3);
  armor.add(reactor);
  const reactorGlow = glowSprite(TEX.cyan, 0.55, 0.95);
  reactorGlow.position.copy(reactor.position);
  armor.add(reactorGlow);
  const reactorLight = new THREE.PointLight(0x7de4ff, 6, 5, 1.8);
  reactorLight.position.copy(reactor.position);
  armor.add(reactorLight);

  // head, faceplate, eyes
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.12, 8), darkM);
  neck.position.y = 2.68;
  armor.add(neck);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.27, 0.23), red);
  head.position.y = 2.86;
  armor.add(head);
  const face = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.18, 0.05), gold);
  face.position.set(0, 2.84, 0.115);
  armor.add(face);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xaef2ff });
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.016, 0.01), eyeMat);
    eye.position.set(s * 0.042, 2.87, 0.145);
    armor.add(eye);
  }
  const eyeGlow = glowSprite(TEX.cyan, 0.3, 0.7);
  eyeGlow.position.set(0, 2.87, 0.16);
  armor.add(eyeGlow);

  // shoulders + arms
  for (const s of [-1, 1]) {
    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), gold);
    pauldron.position.set(s * 0.36, 2.52, 0);
    pauldron.scale.y = 0.8;
    armor.add(pauldron);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.42, 8), red);
    upper.position.set(s * 0.42, 2.24, 0);
    upper.rotation.z = s * 0.12;
    armor.add(upper);
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.4, 8), gold);
    fore.position.set(s * 0.47, 1.83, 0.02);
    fore.rotation.z = s * 0.08;
    armor.add(fore);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.13, 0.09), red);
    hand.position.set(s * 0.5, 1.58, 0.03);
    armor.add(hand);
  }

  return { group: armor, reactorGlow, eyeGlow, reactorLight };
}

function buildWorkshop() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc9bda6);
  scene.fog = new THREE.Fog(0xc9bda6, 12, 34);

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
  const camBase = new THREE.Vector3(0, 2.5, 9.5);
  camera.position.copy(camBase);
  const lookAt = new THREE.Vector3(0.9, 1.8, 0);
  camera.lookAt(lookAt);

  /* room shell */
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(46, 46), std(0x93897a, 0.3, 0.42));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  const wallMat = std(0xb8ad99, 0.15, 0.75);
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(46, 15), wallMat);
  backWall.position.set(0, 7.5, -9);
  scene.add(backWall);
  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(30, 15), wallMat);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-13, 7.5, 0);
  scene.add(leftWall);
  const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(30, 15), wallMat);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.position.set(13, 7.5, 0);
  scene.add(rightWall);

  // warm light strips on the back wall
  const stripMat = new THREE.MeshBasicMaterial({ color: 0xffc27a });
  for (const [y, w] of [[5.6, 16], [2.2, 10]]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, 0.07), stripMat);
    strip.position.set(0, y, -8.9);
    scene.add(strip);
  }
  const stripGlow1 = glowSprite(TEX.warm, 2.4, 0.22);
  stripGlow1.position.set(5, 5.6, -8.7);
  scene.add(stripGlow1);
  const stripGlow2 = glowSprite(TEX.warm, 1.7, 0.18);
  stripGlow2.position.set(-6, 2.2, -8.7);
  scene.add(stripGlow2);

  /* the armor on its assembly stand — right third of frame.
     Placeholder first, real GLB swapped in when it lands. */
  const suit = buildPlaceholderSuit();
  const armor = suit.group;
  armor.position.set(3, 0, 0);
  armor.scale.setScalar(0.8);
  scene.add(armor);

  let glbSuit = null;   // { group, reactorGlow } once the model loads
  let glbFailed = false;

  // The real model: ~1.9 units tall, feet at y≈0, faces +Z. Scale it to the
  // placeholder's footprint and stand it on the same spot.
  const attachGLB = (root) => {
    root.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = false;
        if (o.material) {
          o.material.envMapIntensity = 0.9;
          o.material.needsUpdate = true;
        }
      }
    });
    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    box.getSize(size);
    const center = new THREE.Vector3();
    box.getCenter(center);
    // normalize: feet to y=0, centered on x/z, scaled to the suit's height
    root.position.sub(center);
    root.position.y += size.y / 2;
    const wrap = new THREE.Group();
    wrap.add(root);
    wrap.scale.setScalar(2.32 / Math.max(size.y, 0.001));
    return wrap;
  };

  loadGLB("./models/xlii.glb").then((root) => {
    const wrap = attachGLB(root);
    // stand the figure on the assembly platform, turned three-quarters to camera
    wrap.position.set(3, 0.12, 0);
    wrap.rotation.y = -0.5;
    scene.add(wrap);
    armor.visible = false;          // hide the placeholder
    glbSuit = { group: wrap };
    // a soft cyan glow at the chest so the reactor reads in the dark corners
    const chestGlow = glowSprite(TEX.cyan, 0.5, 0.85);
    chestGlow.position.set(3, 1.62, 0.28);
    scene.add(chestGlow);
    const chestLight = new THREE.PointLight(0x7de4ff, 5, 5, 1.8);
    chestLight.position.set(3, 1.62, 0.3);
    scene.add(chestLight);
    glbSuit.chestGlow = chestGlow;
    glbSuit.chestLight = chestLight;
  }).catch((e) => {
    console.warn("[scenes] iron_man.glb failed to load — keeping placeholder suit", e);
    glbFailed = true;
  });

  /* workbench with tools — left side */
  const bench = new THREE.Group();
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.09, 1.0), std(0x4a4238, 0.4, 0.6));
  top.position.y = 0.95;
  bench.add(top);
  for (const [lx, lz] of [[-1.05, -0.4], [1.05, -0.4], [-1.05, 0.4], [1.05, 0.4]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.95, 0.08), std(0x33302a, 0.5, 0.5));
    leg.position.set(lx, 0.47, lz);
    bench.add(leg);
  }
  const rng = mulberry(7);
  const toolMats = [std(0x9aa0a6, 0.8, 0.3), std(0xd9a520, 0.75, 0.28), std(0x6e767d, 0.75, 0.35)];
  for (let i = 0; i < 9; i++) {
    const m = toolMats[i % 3];
    const g = i % 3 === 0
      ? new THREE.BoxGeometry(0.16 + rng() * 0.2, 0.05, 0.07)
      : i % 3 === 1
        ? new THREE.CylinderGeometry(0.03, 0.03, 0.18 + rng() * 0.15, 6)
        : new THREE.TorusGeometry(0.06, 0.02, 6, 12);
    const tool = new THREE.Mesh(g, m);
    tool.position.set(-1 + rng() * 2, 1.03, -0.3 + rng() * 0.6);
    tool.rotation.set(rng() * 0.4, rng() * Math.PI, rng() * 0.3);
    bench.add(tool);
  }
  // a half-built reactor core on the bench
  const corePiece = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 12),
    new THREE.MeshBasicMaterial({ color: 0x9be8ff }));
  corePiece.position.set(0.55, 1.02, 0.1);
  bench.add(corePiece);
  const coreGlow = glowSprite(TEX.cyan, 0.4, 0.8);
  coreGlow.position.set(0.55, 1.07, 0.1);
  bench.add(coreGlow);
  bench.position.set(-2.7, 0, -1.2);
  bench.rotation.y = 0.35;
  scene.add(bench);

  /* floating holo-schematics */
  const holos = [];
  const holoDefs = [
    [-1.4, 2.3, -2.2, 1.15, 0.72, 0.5],
    [-3.3, 1.9, -1.6, 0.8, 0.55, -0.35],
    [-2.2, 2.8, -2.8, 0.65, 0.45, 0.15],
  ];
  for (const [x, y, z, w, h, ry] of holoDefs) {
    const g = new THREE.Group();
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        color: 0x66e0ff, transparent: true, opacity: 0.16,
        side: THREE.DoubleSide, depthWrite: false,
      }));
    g.add(pane);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, h + 0.04, 0.01),
      new THREE.MeshBasicMaterial({ color: 0x8ceaff, transparent: true, opacity: 0.35 }));
    frame.position.z = -0.005;
    g.add(frame);
    for (let i = 0; i < 3; i++) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(w * (0.3 + 0.5 * rng()), 0.03),
        new THREE.MeshBasicMaterial({
          color: 0xaef2ff, transparent: true, opacity: 0.3, depthWrite: false,
        }));
      bar.position.set((rng() - 0.5) * w * 0.3, (i - 1) * h * 0.25, 0.01);
      g.add(bar);
    }
    g.position.set(x, y, z);
    g.rotation.y = ry;
    scene.add(g);
    holos.push({ g, baseY: y, baseRot: ry, phase: rng() * 6.28 });
  }

  /* lighting */
  scene.add(new THREE.AmbientLight(0xfff1dc, 0.85));
  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x6e6455, 0.5));

  const key = new THREE.SpotLight(0xffe2b0, 60, 16, 0.55, 0.65, 1.6);
  key.position.set(3.4, 7, 3);
  key.target.position.set(3, 1.6, 0);
  scene.add(key, key.target);

  const holoFill = new THREE.PointLight(0x66d8ff, 4, 6, 1.8);
  holoFill.position.set(-2, 2.2, -1.4);
  scene.add(holoFill);

  const stripLight1 = new THREE.PointLight(0xffb066, 5, 9, 1.8);
  stripLight1.position.set(0, 5.4, -8);
  scene.add(stripLight1);
  const stripLight2 = new THREE.PointLight(0xffb066, 3, 7, 1.8);
  stripLight2.position.set(-4, 2.2, -8);
  scene.add(stripLight2);

  /* dust motes */
  const dust = particleField(110, { x: 16, y: 6, z: 10 }, TEX.warm, 0.05, 0.4);
  dust.pts.position.set(0, 0, -1);
  scene.add(dust.pts);

  function anim(t) {
    for (const h of holos) {
      h.g.position.y = h.baseY + Math.sin(t * 0.8 + h.phase) * 0.07;
      h.g.rotation.y = h.baseRot + Math.sin(t * 0.3 + h.phase) * 0.08;
    }
    const pulse = 0.75 + 0.25 * Math.sin(t * 2.2);
    if (glbSuit) {
      // real model: pulse the chest glow + light
      if (glbSuit.chestGlow) {
        glbSuit.chestGlow.material.opacity = 0.85 * pulse;
        glbSuit.chestGlow.scale.setScalar(0.5 * (0.9 + 0.15 * Math.sin(t * 2.2)));
      }
      if (glbSuit.chestLight) glbSuit.chestLight.intensity = 5 * pulse;
      // slow hero turntable so the armor reads as a display piece
      glbSuit.group.rotation.y = -0.5 + Math.sin(t * 0.18) * 0.22;
    } else {
      suit.reactorLight.intensity = 6 * pulse;
      suit.reactorGlow.material.opacity = 0.95 * pulse;
      suit.reactorGlow.scale.setScalar(0.55 * (0.9 + 0.15 * Math.sin(t * 2.2)));
      suit.eyeGlow.material.opacity = 0.55 + 0.2 * Math.sin(t * 3.1);
    }
    coreGlow.material.opacity = 0.6 + 0.25 * Math.sin(t * 1.7 + 1);
    driftField(dust, t, 0.12);
    camera.position.x = camBase.x + Math.sin(t * 0.11) * 0.3;
    camera.position.y = camBase.y + Math.sin(t * 0.07 + 1.3) * 0.12;
    camera.lookAt(lookAt);
  }

  return { scene, camera, anim, get glbLoaded() { return !!glbSuit; }, get glbFailed() { return glbFailed; } };
}

/* ---------------- dark theme: Doom's citadel ---------------- */

function buildDoom() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070b08);
  scene.fog = new THREE.Fog(0x070b08, 9, 28);

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
  const camBase = new THREE.Vector3(0, 2.4, 9.5);
  camera.position.copy(camBase);
  const lookAt = new THREE.Vector3(0.9, 1.9, 0);
  camera.lookAt(lookAt);

  /* the hall */
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(46, 46), std(0x1e251d, 0.25, 0.8));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(46, 16), std(0x161d15, 0.2, 0.85));
  backWall.position.set(0, 8, -10);
  scene.add(backWall);

  const pillarMat = std(0x2a332a, 0.3, 0.75);
  const runeMat = new THREE.MeshBasicMaterial({ color: 0x3fae52 });
  for (const [x, z] of [[-5.5, -3], [5.5, -3], [-7.5, -6.5], [7.5, -6.5], [-4, -8.5], [4, -8.5]]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 9, 10), pillarMat);
    p.position.set(x, 4.5, z);
    scene.add(p);
    for (const y of [1.6, 4.2, 6.8]) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.09, 10), runeMat);
      band.position.set(x, y, z);
      scene.add(band);
    }
    const pg = glowSprite(TEX.green, 1.4, 0.15);
    pg.position.set(x, 4.2, z);
    scene.add(pg);
  }

  /* Doom on his dais — right third of frame */
  const doom = new THREE.Group();
  const dais = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.45, 0.35, 12), std(0x232a22, 0.35, 0.7));
  dais.position.y = 0.17;
  doom.add(dais);

  const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.8, 2.2, 9), std(0x17331d, 0.15, 0.9));
  cloak.position.y = 1.45;
  doom.add(cloak);

  const metalDark = std(0x39423a, 0.8, 0.35);
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.6, 0.32), metalDark);
  chest.position.y = 2.15;
  doom.add(chest);
  for (const s of [-1, 1]) {
    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), metalDark);
    pauldron.position.set(s * 0.4, 2.42, 0);
    pauldron.scale.y = 0.75;
    doom.add(pauldron);
  }

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), std(0x93a093, 0.9, 0.22));
  helmet.position.y = 2.72;
  doom.add(helmet);
  const hood = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.5, 9, 1, true),
    std(0x14291a, 0.1, 0.95, { side: THREE.DoubleSide }));
  hood.position.set(0, 2.86, -0.06);
  doom.add(hood);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff4a3a });
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.018, 0.01), eyeMat);
    eye.position.set(s * 0.05, 2.74, 0.185);
    doom.add(eye);
  }
  const eyeGlow = glowSprite(TEX.red, 0.34, 0.8);
  eyeGlow.position.set(0, 2.74, 0.2);
  doom.add(eyeGlow);

  // raised gauntlet charging green energy
  const armUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.5, 8), metalDark);
  armUpper.position.set(-0.45, 2.5, 0.15);
  armUpper.rotation.z = 0.9;
  doom.add(armUpper);
  const armFore = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.45, 8), std(0x2e382f, 0.7, 0.4));
  armFore.position.set(-0.72, 2.85, 0.25);
  armFore.rotation.z = 1.35;
  doom.add(armFore);
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0x7cfc66 }));
  palm.position.set(-0.92, 3.05, 0.3);
  doom.add(palm);
  const palmGlow = glowSprite(TEX.green, 0.85, 0.95);
  palmGlow.position.copy(palm.position);
  doom.add(palmGlow);
  const palmLight = new THREE.PointLight(0x58d868, 9, 8, 1.7);
  palmLight.position.copy(palm.position);
  doom.add(palmLight);

  // other arm hangs at his side
  const armLow = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.075, 0.75, 8), metalDark);
  armLow.position.set(0.42, 1.95, 0.05);
  armLow.rotation.z = -0.12;
  doom.add(armLow);

  doom.position.set(3, 0, 0);
  doom.scale.setScalar(0.9);
  scene.add(doom);

  /* techno-organic arcs between pillars */
  const arcs = [];
  const up = new THREE.Vector3(0, 1, 0);
  const arcPairs = [
    [[-5.5, -3], [5.5, -3]],
    [[-7.5, -6.5], [7.5, -6.5]],
    [[-4, -8.5], [-7.5, -6.5]],
  ];
  arcPairs.forEach(([p1, p2], i) => {
    const mat = new THREE.MeshBasicMaterial({ color: 0x6dff7c, transparent: true, opacity: 0.5 });
    const a = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 5), mat);
    const dir = new THREE.Vector3(p2[0] - p1[0], 0, p2[1] - p1[1]);
    const len = dir.length();
    dir.normalize();
    a.quaternion.setFromUnitVectors(up, dir);
    a.scale.y = len;
    a.position.set((p1[0] + p2[0]) / 2, 3.1 + (i % 3) * 0.9, (p1[1] + p2[1]) / 2);
    scene.add(a);
    arcs.push({ m: a, ph: i * 2.1 });
  });

  /* runes orbiting Doom */
  const runes = [];
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.3),
      new THREE.MeshBasicMaterial({
        color: 0x58d868, transparent: true, opacity: 0.5,
        side: THREE.DoubleSide, depthWrite: false,
        blending: THREE.AdditiveBlending,
      }));
    scene.add(m);
    runes.push({
      m, phase: i * 1.256, rad: 1.3 + (i % 3) * 0.35,
      y: 1.6 + (i % 4) * 0.45, spd: 0.4 + (i % 3) * 0.15,
    });
  }

  /* braziers */
  const brazierLights = [];
  for (const [x, z] of [[-5.5, -2.7], [5.5, -2.7]]) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffa050 }));
    b.position.set(x, 1.9, z);
    scene.add(b);
    const bg = glowSprite(TEX.orange, 0.7, 0.6);
    bg.position.set(x, 1.95, z);
    scene.add(bg);
    const bl = new THREE.PointLight(0xff8a3d, 5, 7, 1.8);
    bl.position.set(x, 2.1, z);
    scene.add(bl);
    brazierLights.push(bl);
  }

  /* lighting */
  scene.add(new THREE.AmbientLight(0x16240f, 0.85));
  const key = new THREE.SpotLight(0x63e06f, 45, 18, 0.5, 0.7, 1.6);
  key.position.set(3.5, 7, 3.5);
  key.target.position.set(3, 2, 0);
  scene.add(key, key.target);
  const rim = new THREE.PointLight(0xff3a2a, 5, 7, 1.8);
  rim.position.set(3, 2.2, -2.2);
  scene.add(rim);
  const fill = new THREE.PointLight(0x2e5c38, 6, 20, 1.5);
  fill.position.set(0, 3.5, 6);
  scene.add(fill);

  /* embers */
  const embers = particleField(160, { x: 18, y: 7, z: 12 }, TEX.orange, 0.09, 0.75);
  embers.pts.position.set(0, 0, -1);
  scene.add(embers.pts);

  function anim(t) {
    const fl = Math.abs(Math.sin(t * 7.1));
    palmLight.intensity = 9 * (0.6 + 0.4 * fl);
    palmGlow.material.opacity = 0.95 * (0.55 + 0.45 * fl);
    palmGlow.scale.setScalar(0.85 * (0.8 + 0.3 * Math.abs(Math.sin(t * 5.3))));
    eyeGlow.material.opacity = 0.6 + 0.25 * Math.sin(t * 2.6);
    for (const a of arcs) {
      const flash = Math.max(0, Math.sin(t * 12.7 + a.ph));
      a.m.material.opacity = 0.18 + 0.75 * flash * flash * flash;
    }
    for (const r of runes) {
      const ang = t * r.spd + r.phase;
      r.m.position.set(3 + Math.cos(ang) * r.rad, r.y + Math.sin(t * 0.9 + r.phase) * 0.15, Math.sin(ang) * r.rad);
      r.m.rotation.y = -ang;
      r.m.material.opacity = 0.5 + 0.35 * Math.sin(t * 2 + r.phase);
    }
    brazierLights[0].intensity = 5 * (0.75 + 0.25 * Math.sin(t * 8.1 + 2));
    brazierLights[1].intensity = 4 * (0.75 + 0.25 * Math.sin(t * 7.3));
    driftField(embers, t, 0.5);
    camera.position.x = camBase.x + Math.sin(t * 0.1) * 0.28;
    camera.position.y = camBase.y + Math.sin(t * 0.065 + 0.8) * 0.1;
    camera.lookAt(lookAt);
  }

  return { scene, camera, anim };
}

/* ---------------- lifecycle ---------------- */

export function startScenes(getTheme) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canvasLight = document.getElementById("sceneLight");
  const canvasDark = document.getElementById("sceneDark");
  if (!canvasLight || !canvasDark) throw new Error("scene canvases missing");

  const S = { light: buildWorkshop(), dark: buildDoom() };
  const R = { light: null, dark: null };
  try {
    R.light = new THREE.WebGLRenderer({ canvas: canvasLight, antialias: true, preserveDrawingBuffer: true });
    R.dark = new THREE.WebGLRenderer({ canvas: canvasDark, antialias: true, preserveDrawingBuffer: true });
  } catch (e) {
    throw new Error("webgl unavailable: " + e.message);
  }
  for (const w of ["light", "dark"]) {
    R[w].setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR_CAP));
    R[w].setSize(window.innerWidth, window.innerHeight, false);
    S[w].scene.environment = makeEnv(R[w],
      w === "light" ? 0xfff0d8 : 0x1c3320,
      w === "light" ? 0x575044 : 0x050705);
    S[w].scene.environmentIntensity = w === "light" ? 0.4 : 0.3;
  }

  const renderStatic = (which, t) => {
    S[which].anim(t);
    R[which].render(S[which].scene, S[which].camera);
  };

  // one frame each up front: the hidden scene must still hold a valid frame
  // in its preserveDrawingBuffer for the venom capture to snapshot
  renderStatic("light", 0);
  renderStatic("dark", 0);

  let raf = 0;
  const frame = (ts) => {
    raf = requestAnimationFrame(frame);
    const t = ts / 1000;
    const which = getTheme() === "dark" ? "dark" : "light";
    if (!reduced) S[which].anim(t);
    R[which].render(S[which].scene, S[which].camera);
  };
  const start = () => { if (!raf) raf = requestAnimationFrame(frame); };
  const stop = () => { if (raf) { cancelAnimationFrame(raf); raf = 0; } };

  addEventListener("resize", () => {
    for (const w of ["light", "dark"]) {
      R[w].setSize(window.innerWidth, window.innerHeight, false);
      S[w].camera.aspect = window.innerWidth / window.innerHeight;
      S[w].camera.updateProjectionMatrix();
    }
    const t = performance.now() / 1000;
    renderStatic("light", t);
    renderStatic("dark", t);
  });

  if (reduced) {
    // static mode: repaint the active scene only when the theme changes
    new MutationObserver(() => {
      const which = getTheme() === "dark" ? "dark" : "light";
      renderStatic(which, 0);
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  } else {
    document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
    start();
  }

  window.__scenes = {
    light: S.light, dark: S.dark,
    info: () => ({
      reduced, running: !!raf,
      glbLoaded: S.light.glbLoaded, glbFailed: S.light.glbFailed,
    }),
  };
  return { reduced };
}