// @ts-nocheck — three@0.170 ships no TypeScript entry. Scene math stays checked elsewhere.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { LDrawLoader } from "three/examples/jsm/loaders/LDrawLoader.js";
import { expandScene, orderBlocks } from "../scene/expand.js";
import { themeByName } from "../scene/palette.js";
import { cameraPose, framingFromBlocks, pathPose, type Framing } from "../scene/camera.js";
import { lightLevels, placement, resolveBeats, skyBlend, sunPose, type ResolvedBeats } from "../scene/anim.js";
import type { Animation, Block, CameraBeat, CameraMove, Palette, Quality, SceneSpec, Style, TextMark, ThemeName } from "../types.js";

export interface RenderPayload {
  style: Style;
  theme: ThemeName;
  scene: SceneSpec;
  width: number;
  height: number;
  seed: number;
  quality: Quality;
  camera: { move?: CameraMove; orbitDeg?: number; dolly?: number; path?: CameraBeat[] };
  fontUrl?: string;
  ldrawBase?: string;
}

interface Item {
  block: Block;
  mesh: THREE.InstancedMesh;
  index: number;
  studStart: number;
  studCount: number;
  /** False for ground and scenery that do not move. Their matrices are set once. */
  live: boolean;
}

const studLocalsCache = new Map<string, THREE.Matrix4[]>();

class Engine {
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private canvas!: HTMLCanvasElement;
  private items: Item[] = [];
  private studMesh: THREE.InstancedMesh | null = null;
  private framing!: Framing;
  private palette!: Palette;
  private animation: Animation = "hold";
  private move: CameraMove = "orbit";
  private orbitDeg = 11;
  private dolly?: number;
  private center = { x: 0, z: 0 };
  private keepMats: Array<{ mat: THREE.MeshPhongMaterial; color: THREE.Color }> = [];
  private fadeMats: Array<{ mat: THREE.MeshPhongMaterial; color: THREE.Color }> = [];
  private nightGlass = new THREE.Color("#2a3340");
  private lamp: THREE.PointLight | null = null;
  private beats: ResolvedBeats = resolveBeats();
  private focus: { x: number; y: number; z: number } | null = null;
  private quality: Quality = "standard";
  private spin = new THREE.Matrix4();
  private yawM = new THREE.Matrix4();
  private pitchM = new THREE.Matrix4();
  private rollM = new THREE.Matrix4();
  private translateM = new THREE.Matrix4();
  private pivotM = new THREE.Matrix4();
  private scaleM = new THREE.Matrix4();
  private ldraw: THREE.Object3D | null = null;
  private dummy = new THREE.Object3D();
  private parent = new THREE.Matrix4();
  private studWorld = new THREE.Matrix4();
  private ready = false;
  private sunLight: THREE.DirectionalLight | null = null;
  private hemi: THREE.HemisphereLight | null = null;
  private skyTex: THREE.CanvasTexture | null = null;
  private lightStops: ThemeName[] = [];
  private sourceBlocks: Block[] = [];
  private cameraPath: CameraBeat[] = [];
  private aspect = 9 / 16;
  private staticPosed = false;

  async init(payload: RenderPayload): Promise<void> {
    this.palette = themeByName(payload.theme);
    this.animation = payload.scene.animation ?? "hold";
    this.move = payload.camera.move ?? "orbit";
    this.orbitDeg = payload.camera.orbitDeg ?? 11;
    this.dolly = payload.camera.dolly;
    this.beats = resolveBeats(payload.scene.beats);
    this.cameraPath = payload.camera.path ?? [];
    this.aspect = payload.width / payload.height;
    this.quality = payload.quality;
    this.keepMats = [];
    this.fadeMats = [];
    this.focus = null;
    this.canvas = document.getElementById("c") as HTMLCanvasElement;
    this.canvas.width = payload.width;
    this.canvas.height = payload.height;
    if (!this.renderer) {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: payload.quality === "high",
        preserveDrawingBuffer: true,
        powerPreference: "high-performance",
      });
      if (!this.renderer.getContext()) throw new Error("WebGL 不可用");
      this.renderer.setPixelRatio(1);
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    }
    this.renderer.toneMappingExposure = this.palette.exposure;
    this.renderer.setSize(payload.width, payload.height, false);
    const shadows = payload.quality !== "draft";
    this.renderer.shadowMap.enabled = shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.items = [];
    this.studMesh = null;
    this.staticPosed = false;
    this.lamp = null;
    this.ldraw = null;
    this.scene.background = new THREE.Color(this.palette.fog);
    this.camera = new THREE.PerspectiveCamera(32, payload.width / payload.height, 0.1, 400);

    this.lightStops = payload.scene.light?.length ? [...payload.scene.light] : [payload.theme];
    this.skyTex = skyTexture(this.palette.skyTop, this.palette.skyBottom);
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(220, 28, 18),
      new THREE.MeshBasicMaterial({ map: this.skyTex, side: THREE.BackSide, depthWrite: false, fog: false }),
    );
    this.scene.add(sky);

    this.hemi = new THREE.HemisphereLight(this.palette.hemiSky, this.palette.hemiGround, 0.62);
    this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(this.palette.sun, this.palette.sunIntensity);
    this.sunLight = sun;
    sun.position.set(16, 24, 12);
    sun.castShadow = shadows;
    const map = payload.quality === "draft" ? 256 : 1024;
    sun.shadow.mapSize.set(map, map);
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 80;
    const ext = 16;
    sun.shadow.camera.left = -ext;
    sun.shadow.camera.right = ext;
    sun.shadow.camera.top = ext;
    sun.shadow.camera.bottom = -ext;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.018;
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(this.palette.fill, 0.4);
    fill.position.set(-8, 10, 18);
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight("#c5d4e6", 0.2);
    rim.position.set(-12, 14, -16);
    this.scene.add(rim);

    if (payload.quality === "high") {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    }

    const groundColor = payload.style === "voxel" ? "#4e4034" : this.palette.ground;
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(90, 40),
      new THREE.MeshLambertMaterial({ color: groundColor }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.04;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const expanded = expandScene(payload.scene, payload.style, payload.theme, payload.seed);
    let blocks = expanded.blocks.slice();
    this.ldraw = null;
    if (payload.ldrawBase && payload.scene.ldraw) {
      const loaded = await tryLDraw(payload.scene.ldraw, payload.ldrawBase);
      if (loaded) {
        this.scene.add(loaded);
        this.ldraw = loaded;
        blocks = blocks.filter((b) => b.tag !== "ldraw");
      }
    }
    const textBlocks = await rasterText(expanded.texts, payload.fontUrl);
    blocks = blocks.concat(textBlocks);
    orderBlocks(blocks);
    this.sourceBlocks = blocks;
    this.center = centroid(blocks);
    this.framing = framingFromBlocks(blocks, payload.width / payload.height);
    const walker = blocks.find((block) => block.tag === "character" && block.goalX !== undefined);
    this.focus = walker ? { x: walker.goalX as number, y: 1.55, z: walker.goalZ as number } : null;
    this.scene.fog = new THREE.Fog(this.palette.fog, this.framing.distance * 1.25, this.framing.distance * 3);
    this.buildInstances(blocks, payload.quality, shadows);
    this.placeLamp(blocks);
    this.ready = true;
    this.frame(0, 2);
  }

  frame(t: number, duration: number): { jpeg: string; checksum: number; variance: number } {
    if (!this.ready) throw new Error("renderer 尚未 init");
    const pose = this.cameraPath.length
      ? pathPose(this.sourceBlocks, this.cameraPath, t, duration, this.aspect, this.animation, this.beats)
      : cameraPose(this.framing, this.move, t, duration, {
        orbitDeg: this.orbitDeg,
        dolly: this.dolly,
        focus: this.focus ?? undefined,
      });
    this.camera.fov = pose.fov;
    this.camera.position.set(pose.px, pose.py, pose.pz);
    this.camera.lookAt(pose.tx, pose.ty, pose.tz);
    this.camera.updateProjectionMatrix();
    this.poseBlocks(t, duration);
    this.poseLDraw(t, duration);
    this.applySky(t, duration);
    const lights = lightLevels(this.animation, t, duration, this.beats);
    for (const entry of this.keepMats) {
      entry.mat.emissiveIntensity = lights.keep;
      entry.mat.color.copy(this.nightGlass).lerp(entry.color, lights.on);
    }
    for (const entry of this.fadeMats) {
      const glow = lights.on * (1 - lights.off);
      entry.mat.emissiveIntensity = lights.keep * (1 - lights.off);
      entry.mat.color.copy(this.nightGlass).lerp(entry.color, glow);
      entry.mat.opacity = 0.82 - (1 - glow) * 0.22;
    }
    if (this.lamp) this.lamp.intensity = lights.lamp * 2.15;
    this.renderer.render(this.scene, this.camera);
    const stats = sample(this.renderer, this.canvas);
    const jpegQ = this.quality === "high" ? 0.95 : this.quality === "draft" ? 0.84 : 0.93;
    const jpeg = this.canvas.toDataURL("image/jpeg", jpegQ);
    return { jpeg, checksum: stats.checksum, variance: stats.variance };
  }

  private poseBlocks(t: number, duration: number): void {
    const count = this.items.length || 1;
    const list = this.staticPosed ? this.items.filter((item) => item.live) : this.items;
    const touched = new Set<THREE.InstancedMesh>();
    let studsMoved = false;
    for (const item of list) {
      const p = placement(item.block, count, t, duration, this.animation, this.center, this.beats);
      let y = p.y;
      if (item.block.tag === "water") y += Math.sin(t * 1.25 + item.block.x) * 0.02;
      const scale = p.visible ? 1 : 0.0001;
      const joint = p.joint || 0;
      if (joint || p.rx || p.ry || p.rz) {
        this.translateM.makeTranslation(p.x, y + joint, p.z);
        this.yawM.makeRotationY(p.ry || 0);
        this.pitchM.makeRotationX(p.rx || 0);
        this.rollM.makeRotationZ(p.rz || 0);
        this.spin.multiplyMatrices(this.yawM, this.pitchM).multiply(this.rollM);
        this.pivotM.makeTranslation(0, -joint, 0);
        this.scaleM.makeScale(scale, scale, scale);
        this.dummy.matrix.identity();
        this.dummy.matrix.multiply(this.translateM).multiply(this.spin).multiply(this.pivotM).multiply(this.scaleM);
      } else {
        this.dummy.position.set(p.x, y, p.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(scale);
        this.dummy.updateMatrix();
      }
      item.mesh.setMatrixAt(item.index, this.dummy.matrix);
      touched.add(item.mesh);
      if (item.studCount && this.studMesh) {
        studsMoved = true;
        this.parent.copy(this.dummy.matrix);
        const locals = studLocals(item.block);
        for (let s = 0; s < item.studCount; s++) {
          this.studWorld.multiplyMatrices(this.parent, locals[s]);
          this.studMesh.setMatrixAt(item.studStart + s, this.studWorld);
        }
      }
    }
    for (const mesh of touched) mesh.instanceMatrix.needsUpdate = true;
    if (studsMoved && this.studMesh) this.studMesh.instanceMatrix.needsUpdate = true;
    this.staticPosed = true;
  }

  private applySky(t: number, duration: number): void {
    if (this.lightStops.length <= 1 || !this.sunLight || !this.hemi || !this.skyTex) return;
    const sample = skyBlend(this.lightStops.length, t, duration);
    const a = themeByName(this.lightStops[sample.index]);
    const b = themeByName(this.lightStops[sample.next]);
    const k = sample.blend;
    const fog = mixHex(a.fog, b.fog, k);
    const top = mixHex(a.skyTop, b.skyTop, k);
    const bottom = mixHex(a.skyBottom, b.skyBottom, k);
    (this.scene.background as THREE.Color).set(fog);
    if (this.scene.fog) (this.scene.fog as THREE.Fog).color.set(fog);
    this.hemi.color.set(mixHex(a.hemiSky, b.hemiSky, k));
    this.hemi.groundColor.set(mixHex(a.hemiGround, b.hemiGround, k));
    this.sunLight.color.set(mixHex(a.sun, b.sun, k));
    this.sunLight.intensity = a.sunIntensity + (b.sunIntensity - a.sunIntensity) * k;
    const pose = sunPose(t, duration, true);
    this.sunLight.position.set(pose.x, pose.y, pose.z);
    const canvas = this.skyTex.image as HTMLCanvasElement;
    const g = canvas.getContext("2d");
    if (!g) return;
    const grd = g.createLinearGradient(0, 0, 0, canvas.height);
    grd.addColorStop(0, top);
    grd.addColorStop(0.46, bottom);
    grd.addColorStop(0.74, mixHex(bottom, "#d7e4f4", 0.2));
    grd.addColorStop(1, bottom);
    g.fillStyle = grd;
    g.fillRect(0, 0, canvas.width, canvas.height);
    this.skyTex.needsUpdate = true;
  }

  private poseLDraw(t: number, duration: number): void {
    if (!this.ldraw) return;
    const steps = Number(this.ldraw.userData.numBuildingSteps) || 1;
    const u = this.animation === "hold" ? 1 : Math.max(0, Math.min(1, t / Math.max(0.2, duration * 0.7)));
    const step = Math.max(1, Math.ceil(u * steps));
    this.ldraw.traverse((obj) => {
      const s = obj.userData?.buildingStep;
      if (typeof s === "number") obj.visible = s <= step;
    });
  }

  private buildInstances(blocks: Block[], quality: Quality, shadows: boolean): void {
    const groups = new Map<string, Block[]>();
    for (const block of blocks) {
      const key = `${block.shape}|${block.tag ?? ""}|${block.voxel ?? ""}|${round(block.w)}|${round(block.h)}|${round(block.d)}|${block.emissive ?? ""}|${block.lamp ?? ""}|${block.transparent ? "a" : ""}|${quality}`;
      const list = groups.get(key);
      if (list) list.push(block);
      else groups.set(key, [block]);
    }
    let studTotal = 0;
    const plans: Array<{ blocks: Block[]; studsEach: number }> = [];
    for (const list of groups.values()) {
      const studsEach = studsFor(list[0], quality);
      studTotal += studsEach * list.length;
      plans.push({ blocks: list, studsEach });
    }
    const plastic = makePlastic(quality);
    const studMat = plastic;
    if (studTotal > 0) {
      this.studMesh = new THREE.InstancedMesh(studGeometry(), studMat, studTotal);
      this.studMesh.castShadow = shadows;
      this.studMesh.receiveShadow = true;
      this.studMesh.frustumCulled = false;
      this.scene.add(this.studMesh);
    }
    let studCursor = 0;
    for (const plan of plans) {
      const sampleBlock = plan.blocks[0];
      const mat = materialFor(sampleBlock, quality, plastic);
      if (!sampleBlock.voxel && sampleBlock.emissive && isPhong(mat)) {
        if (sampleBlock.lamp === "fade") this.fadeMats.push({ mat, color: mat.color.clone() });
        else this.keepMats.push({ mat, color: mat.color.clone() });
      }
      const mesh = new THREE.InstancedMesh(bodyGeometry(sampleBlock, quality), mat, plan.blocks.length);
      const farPlate = sampleBlock.tag === "ground" && sampleBlock.shape === "box";
      mesh.castShadow = shadows && !sampleBlock.transparent && !farPlate;
      mesh.receiveShadow = !farPlate;
      mesh.frustumCulled = false;
      plan.blocks.forEach((block, index) => {
        const tint = block.voxel && block.voxel !== "water" ? "#ffffff" : block.color;
        mesh.setColorAt(index, new THREE.Color(tint));
        if (this.studMesh && plan.studsEach) {
          const c = new THREE.Color(block.color);
          for (let s = 0; s < plan.studsEach; s++) this.studMesh.setColorAt(studCursor + s, c);
        }
        this.items.push({
          block,
          mesh,
          index,
          studStart: studCursor,
          studCount: plan.studsEach,
          live: blockMoves(block, this.animation),
        });
        studCursor += plan.studsEach;
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.scene.add(mesh);
    }
    if (this.studMesh?.instanceColor) this.studMesh.instanceColor.needsUpdate = true;
  }

  private placeLamp(blocks: Block[]): void {
    const lights = blocks.filter((b) => b.emissive);
    if (!lights.length) return;
    const x = lights.reduce((s, b) => s + b.x, 0) / lights.length;
    const y = lights.reduce((s, b) => s + b.y, 0) / lights.length;
    const z = lights.reduce((s, b) => s + b.z, 0) / lights.length;
    this.lamp = new THREE.PointLight("#ffc48a", 0, 16, 2);
    this.lamp.position.set(x, y + 0.4, z + 0.8);
    this.scene.add(this.lamp);
  }

}

function round(n: number): string {
  return n.toFixed(2);
}

function centroid(blocks: Block[]): { x: number; z: number } {
  const use = blocks.filter((b) => b.tag !== "ground");
  const list = use.length ? use : blocks;
  if (!list.length) return { x: 0, z: 0 };
  return {
    x: list.reduce((s, b) => s + b.x, 0) / list.length,
    z: list.reduce((s, b) => s + b.z, 0) / list.length,
  };
}

function smooth(t: number, a: number, b: number): number {
  if (t <= a) return 0;
  if (t >= b) return 1;
  const u = (t - a) / (b - a);
  return u * u * (3 - 2 * u);
}

function makePlastic(quality: Quality): THREE.Material {
  if (quality === "high") {
    return new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.38, metalness: 0.04 });
  }
  if (quality === "draft") return new THREE.MeshLambertMaterial({ color: "#ffffff" });
  return new THREE.MeshPhongMaterial({ color: "#ffffff", shininess: 28, specular: new THREE.Color("#fff1d8") });
}

function isPhong(mat: THREE.Material): mat is THREE.MeshPhongMaterial {
  return (mat as THREE.MeshPhongMaterial).isMeshPhongMaterial === true;
}

function blockMoves(block: Block, animation: Animation): boolean {
  if (block.tag === "character" || block.tag === "vehicle" || block.tag === "water") return true;
  if (animation === "hold") return false;
  return block.tag !== "ground" && block.tag !== "scenery" && block.tag !== "text";
}

function studsFor(block: Block, quality: Quality): number {
  if (quality === "draft" || block.shape !== "studded") return 0;
  return Math.max(1, Math.round(block.w)) * Math.max(1, Math.round(block.d));
}

const plateTex = new Map<string, THREE.Material>();

function studPlateTexture(w: number, d: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("无法绘制板贴图");
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, 32, 32);
  g.fillStyle = "#c8c8c8";
  g.beginPath();
  g.arc(16, 16, 10, 0, Math.PI * 2);
  g.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(w, d);
  return tex;
}

function groundPlateMaterial(block: Block, quality: Quality): THREE.Material {
  const w = Math.max(1, Math.round(block.w));
  const d = Math.max(1, Math.round(block.d));
  const key = `${w}x${d}|${quality}`;
  const hit = plateTex.get(key);
  if (hit) return hit;
  const map = studPlateTexture(w, d);
  const mat = quality === "draft"
    ? new THREE.MeshLambertMaterial({ color: "#ffffff", map })
    : new THREE.MeshPhongMaterial({ color: "#ffffff", map, shininess: 8, specular: new THREE.Color("#fff1d8") });
  plateTex.set(key, mat);
  return mat;
}

function materialFor(block: Block, quality: Quality, plastic: THREE.Material): THREE.Material {
  if (block.voxel) return voxelMaterial(block.voxel, block);
  if (block.tag === "ground" && block.shape === "box") return groundPlateMaterial(block, quality);
  if (block.emissive || block.transparent) {
    return new THREE.MeshPhongMaterial({
      color: new THREE.Color(block.color),
      emissive: new THREE.Color(block.emissive || "#000000"),
      emissiveIntensity: 0.8,
      shininess: 50,
      specular: new THREE.Color("#fff6e4"),
      transparent: !!block.transparent,
      opacity: block.transparent ? 0.8 : 1,
      depthWrite: !block.transparent,
    });
  }
  void quality;
  return plastic;
}

const voxelMats = new Map<string, THREE.Material | THREE.Material[]>();

function voxelMaterial(kind: string, block: Block): THREE.Material | THREE.Material[] {
  const cached = voxelMats.get(kind);
  if (cached) return cached;
  const lambert = (map: THREE.Texture, opts: Partial<THREE.MeshLambertMaterialParameters> = {}) =>
    new THREE.MeshLambertMaterial({ map, ...opts });
  let mat: THREE.Material | THREE.Material[];
  if (kind === "grass") {
    mat = [
      lambert(texSideGrass()), lambert(texSideGrass()),
      lambert(texGrassTop()), lambert(texDirt()),
      lambert(texSideGrass()), lambert(texSideGrass()),
    ];
  } else if (kind === "log") {
    mat = [
      lambert(texBark()), lambert(texBark()),
      lambert(texRings()), lambert(texRings()),
      lambert(texBark()), lambert(texBark()),
    ];
  } else if (kind === "head") {
    mat = [
      lambert(texSkin()), lambert(texSkin()),
      lambert(texHair()), lambert(texSkin()),
      lambert(texFace()), lambert(texSkin()),
    ];
  } else if (kind === "leaves") {
    mat = lambert(texLeaves(), { alphaTest: 0.5 });
  } else if (kind === "glass") {
    const m = new THREE.MeshPhongMaterial({
      color: new THREE.Color(block.emissive || "#cfe8ff"),
      emissive: new THREE.Color(block.emissive || "#f0d08a"),
      emissiveIntensity: 0.7,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      shininess: 40,
    });
    mat = m;
  } else if (kind === "water") {
    mat = new THREE.MeshPhongMaterial({
      color: "#3d83a8", transparent: true, opacity: 0.72, shininess: 80, depthWrite: false,
    });
  } else {
    const maps: Record<string, () => THREE.CanvasTexture> = {
      dirt: texDirt, stone: texStone, plank: texPlank, sand: texSand, brick: texBrick,
      cloth: texCloth, pants: texPants, skin: texSkin,
    };
    mat = lambert((maps[kind] ?? texStone)());
  }
  voxelMats.set(kind, mat);
  return mat;
}

const geoCache = new Map<string, THREE.BufferGeometry>();

function bodyGeometry(block: Block, quality: Quality): THREE.BufferGeometry {
  if (block.voxel) {
    const key = `vox|${block.h.toFixed(2)}`;
    const hit = geoCache.get(key);
    if (hit) return hit;
    const geo = new THREE.BoxGeometry(1, block.h, 1);
    geoCache.set(key, geo);
    return geo;
  }
  if (block.shape === "round" || block.shape === "cone") {
    const key = `${block.shape}|${quality}|${block.w.toFixed(2)}|${block.h.toFixed(2)}|${block.d.toFixed(2)}`;
    const hit = geoCache.get(key);
    if (hit) return hit;
    const radius = Math.max(0.08, Math.min(block.w, block.d) * 0.46);
    const geo = block.shape === "cone"
      ? new THREE.ConeGeometry(radius, Math.max(0.08, block.h), 10)
      : new THREE.CylinderGeometry(radius, radius, Math.max(0.08, block.h), 12);
    geoCache.set(key, geo);
    return geo;
  }
  const key = `body|${quality}|${block.w.toFixed(2)}|${block.h.toFixed(2)}|${block.d.toFixed(2)}|${block.shape}`;
  const hit = geoCache.get(key);
  if (hit) return hit;
  // A fixed inset keeps a hairline between bricks. A percentage gap splits large plates.
  const inset = quality === "draft" ? 0.01 : 0.02;
  const bw = Math.max(0.05, block.w - inset * 2);
  const bh = Math.max(0.05, block.h * (quality === "draft" ? 0.99 : 0.988));
  const bd = Math.max(0.05, block.d - inset * 2);
  const radius = Math.min(0.06, bw, bh, bd) * 0.18;
  const geo = quality === "draft"
    ? new THREE.BoxGeometry(bw, bh, bd)
    : new RoundedBoxGeometry(bw, bh, bd, 2, radius);
  geoCache.set(key, geo);
  return geo;
}

function studGeometry(): THREE.BufferGeometry {
  const hit = geoCache.get("stud");
  if (hit) return hit;
  const geo = new THREE.CylinderGeometry(0.26, 0.26, 0.16, 8);
  geoCache.set("stud", geo);
  return geo;
}

function studLocals(block: Block): THREE.Matrix4[] {
  const w = Math.max(1, Math.round(block.w));
  const d = Math.max(1, Math.round(block.d));
  const key = `${w}x${d}x${block.h.toFixed(2)}`;
  const hit = studLocalsCache.get(key);
  if (hit) return hit;
  const locals: THREE.Matrix4[] = [];
  const y = (block.h * 0.98) / 2 + 0.08;
  for (let iz = 0; iz < d; iz++) {
    for (let ix = 0; ix < w; ix++) {
      const m = new THREE.Matrix4();
      m.makeTranslation(ix - (w - 1) / 2, y, iz - (d - 1) / 2);
      locals.push(m);
    }
  }
  studLocalsCache.set(key, locals);
  return locals;
}

function mixHex(a: string, b: string, t: number): string {
  const pa = Number.parseInt(a.slice(1), 16);
  const pb = Number.parseInt(b.slice(1), 16);
  const ch = (shift: number) => {
    const ca = (pa >> shift) & 255;
    const cb = (pb >> shift) & 255;
    return Math.round(ca + (cb - ca) * t);
  };
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0")}`;
}

function skyTexture(top: string, bottom: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 256;
  const g = c.getContext("2d")!;
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, top);
  grd.addColorStop(0.46, bottom);
  grd.addColorStop(0.74, mixHex(bottom, "#d7e4f4", 0.2));
  grd.addColorStop(1, bottom);
  g.fillStyle = grd;
  g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function sample(renderer: THREE.WebGLRenderer, canvas: HTMLCanvasElement): { checksum: number; variance: number } {
  const gl = renderer.getContext();
  const w = 48;
  const h = 48;
  const x = Math.max(0, Math.floor(canvas.width / 2 - w / 2));
  const y = Math.max(0, Math.floor(canvas.height * 0.42));
  const pix = new Uint8Array(w * h * 4);
  gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pix);
  let sum = 0;
  let sum2 = 0;
  let checksum = 0;
  const n = w * h;
  for (let i = 0; i < pix.length; i += 4) {
    const l = pix[i] + pix[i + 1] + pix[i + 2];
    sum += l;
    sum2 += l * l;
    checksum = (checksum + l) % 1000003;
  }
  const mean = sum / n;
  return { checksum, variance: sum2 / n - mean * mean };
}

async function rasterText(marks: TextMark[], fontUrl?: string): Promise<Block[]> {
  if (!marks.length) return [];
  let family = "sans-serif";
  if (fontUrl) {
    try {
      const face = new FontFace("BVFont", `url(${fontUrl})`);
      await face.load();
      document.fonts.add(face);
      family = "BVFont";
    } catch {
      family = "sans-serif";
    }
  }
  const blocks: Block[] = [];
  for (const mark of marks) {
    const canvas = document.createElement("canvas");
    const px = 72;
    canvas.width = px * [...mark.text].length + 8;
    canvas.height = px;
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#fff";
    ctx.font = `64px "${family}"`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillText(mark.text, canvas.width / 2, canvas.height / 2 + 2);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const step = 8;
    const cols = Math.ceil(canvas.width / step);
    let placed = 0;
    for (let py = 0; py < canvas.height; py += step) {
      for (let x = 0; x < canvas.width; x += step) {
        const i = (py * canvas.width + x) * 4;
        if (img.data[i + 3] < 90) continue;
        if (placed++ > 200) break;
        const col = x / step - cols / 2;
        const row = (canvas.height - py) / step;
        blocks.push({
          x: mark.x + col * 0.46,
          y: mark.y + row * 0.46 + 0.3,
          z: mark.z,
          w: 0.42, h: 0.42, d: 0.42,
          color: mark.color,
          shape: "box",
          tag: "text",
          order: 0,
        });
      }
    }
  }
  return blocks;
}

async function tryLDraw(text: string, base: string): Promise<THREE.Object3D | null> {
  try {
    const loader = new LDrawLoader();
    const root = base.endsWith("/") ? base : `${base}/`;
    try {
      await loader.preloadMaterials(`${root}LDConfig.ldr`);
    } catch {
      loader.setMaterials([]);
    }
    loader.setPath(root);
    const group = await new Promise<THREE.Group>((resolve, reject) => {
      loader.parse(text, resolve, reject);
    });
    group.rotation.x = Math.PI;
    group.scale.setScalar(1 / 20);
    group.updateMatrixWorld(true);
    return group;
  } catch (err) {
    console.warn("LDrawLoader 回退到程序化积木", err);
    return null;
  }
}

function pixelCanvas(paint: (g: CanvasRenderingContext2D, px: (x: number, y: number, color: string) => void) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 16;
  const g = c.getContext("2d")!;
  const px = (x: number, y: number, color: string) => {
    g.fillStyle = color;
    g.fillRect(x, y, 1, 1);
  };
  paint(g, px);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function rng(n: number): number {
  let x = (n * 1103515245 + 12345) >>> 0;
  return (x & 0xffff) / 0xffff;
}

function texGrassTop(): THREE.CanvasTexture {
  return pixelCanvas((g, px) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const n = rng(x * 17 + y * 31);
      px(x, y, n > 0.82 ? "#4f8a46" : n > 0.5 ? "#3f7a3c" : "#367234");
    }
  });
}
function texSideGrass(): THREE.CanvasTexture {
  return pixelCanvas((g, px) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      if (y < 4) px(x, y, rng(x + y * 3) > 0.5 ? "#3f7a3c" : "#4e8a44");
      else px(x, y, rng(x * 9 + y) > 0.7 ? "#6a4a30" : "#7a5536");
    }
  });
}
function texDirt(): THREE.CanvasTexture {
  return pixelCanvas((g, px) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px(x, y, rng(x * 13 + y * 7) > 0.75 ? "#6a4630" : "#7d5638");
  });
}
function texStone(): THREE.CanvasTexture {
  return pixelCanvas((g, px) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const n = rng(x * 19 + y * 23);
      px(x, y, n > 0.88 ? "#6e7378" : n > 0.5 ? "#8b9096" : "#9aa0a6");
    }
  });
}
function texBark(): THREE.CanvasTexture {
  return pixelCanvas((g, px) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px(x, y, x % 4 === 0 ? "#4a301c" : "#6b4630");
  });
}
function texRings(): THREE.CanvasTexture {
  return pixelCanvas((g, px) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      px(x, y, Math.floor(d) % 2 === 0 ? "#c4a06a" : "#a8844e");
    }
  });
}
function texPlank(): THREE.CanvasTexture {
  return pixelCanvas((g, px) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px(x, y, y % 5 === 0 ? "#a88858" : "#c4a574");
  });
}
function texSand(): THREE.CanvasTexture {
  return pixelCanvas((g, px) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px(x, y, rng(x * 3 + y * 11) > 0.8 ? "#cbb88a" : "#e0d0a4");
  });
}
function texBrick(): THREE.CanvasTexture {
  return pixelCanvas((g, px) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const mortar = y % 8 === 0 || (x + (Math.floor(y / 8) % 2) * 8) % 8 === 0;
      px(x, y, mortar ? "#6e3030" : "#a84840");
    }
  });
}
function texCloth(): THREE.CanvasTexture {
  return pixelCanvas((g, px) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px(x, y, (x + y) % 4 === 0 ? "#314864" : "#3e5c84");
  });
}
function texPants(): THREE.CanvasTexture {
  return pixelCanvas((g, px) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px(x, y, x === 7 ? "#1c2228" : "#2b323b");
  });
}
function texSkin(): THREE.CanvasTexture {
  return pixelCanvas((g, px) => {
    g.fillStyle = "#f0c6a2";
    g.fillRect(0, 0, 16, 16);
  });
}
function texHair(): THREE.CanvasTexture {
  return pixelCanvas((g, px) => {
    g.fillStyle = "#241e1a";
    g.fillRect(0, 0, 16, 16);
  });
}
function texFace(): THREE.CanvasTexture {
  return pixelCanvas((g, px) => {
    g.fillStyle = "#f0c6a2";
    g.fillRect(0, 0, 16, 16);
    px(5, 6, "#2a211c"); px(6, 6, "#2a211c");
    px(10, 6, "#2a211c"); px(11, 6, "#2a211c");
    px(7, 11, "#a86858"); px(8, 11, "#a86858");
  });
}
function texLeaves(): THREE.CanvasTexture {
  return pixelCanvas((g, px) => {
    g.clearRect(0, 0, 16, 16);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const n = rng(x * 29 + y * 13);
      if (n < 0.18) continue;
      px(x, y, n > 0.7 ? "#2f6a38" : "#3d7a44");
    }
  });
}

const engine = new Engine();

declare global {
  interface Window {
    __bv: {
      init: (payload: RenderPayload) => Promise<void>;
      frame: (t: number, duration: number) => { jpeg: string; checksum: number; variance: number };
    };
  }
}

window.__bv = {
  init: (payload) => engine.init(payload),
  frame: (t, duration) => engine.frame(t, duration),
};
