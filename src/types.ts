export type Style = "lego" | "voxel";
export type ThemeName = "ink" | "paper" | "dusk" | "studio";
export type CameraMove = "dolly-in" | "dolly-out" | "orbit" | "crane" | "static";
export type Animation = "build" | "hold" | "collapse" | "explode";
export type PropKind =
  | "ground"
  | "house"
  | "tower"
  | "tree"
  | "character"
  | "text"
  | "platform"
  | "path"
  | "water"
  | "hill";
export type Quality = "draft" | "standard" | "high";

export interface Prop {
  kind: PropKind;
  at?: number[];
  size?: number;
  height?: number;
  text?: string;
  color?: string;
  roof?: string;
  facing?: number;
}

export interface CameraSpec {
  move?: CameraMove;
  orbitDeg?: number;
  dolly?: number;
}

export interface SceneSpec {
  animation?: Animation;
  seed?: number;
  props?: Prop[];
  ldraw?: string;
}

export interface Shot {
  say: string;
  durationHint?: number;
  camera?: CameraSpec;
  scene: SceneSpec;
}

export interface Storyboard {
  v: 1;
  title?: string;
  style?: Style;
  theme?: ThemeName;
  aspect?: "portrait" | "landscape";
  voice?: string;
  rate?: string;
  fps?: number;
  width?: number;
  height?: number;
  seed?: number;
  shots: Shot[];
}

export interface Block {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: string;
  shape: "studded" | "box";
  voxel?: string;
  emissive?: string;
  transparent?: boolean;
  tag?: string;
  order: number;
}

export interface TextMark {
  text: string;
  x: number;
  y: number;
  z: number;
  color: string;
}

export interface ExpandedScene {
  blocks: Block[];
  texts: TextMark[];
}

export interface Word {
  w: string;
  s: number;
  e: number;
}

export interface Cue {
  start: number;
  end: number;
  text: string;
}

export interface ShotTiming {
  index: number;
  say: string;
  start: number;
  dur: number;
  voiceStart: number;
  voiceDur: number;
  words: Word[];
}

export interface Palette {
  skyTop: string;
  skyBottom: string;
  fog: string;
  ground: string;
  hemiSky: string;
  hemiGround: string;
  sun: string;
  fill: string;
  sunIntensity: number;
  exposure: number;
  colors: {
    pad: string;
    wall: string;
    roof: string;
    door: string;
    glass: string;
    trunk: string;
    leaf: string;
    shirt: string;
    pants: string;
    skin: string;
    hair: string;
    path: string;
    water: string;
    tower: string;
    towerTop: string;
    accent: string;
    device: string;
    screen: string;
    stone: string;
    plank: string;
    sand: string;
  };
}
