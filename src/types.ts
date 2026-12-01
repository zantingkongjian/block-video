export type Style = "lego" | "voxel";
export type ThemeName = "ink" | "paper" | "dusk" | "studio" | "morning" | "overcast";
export type CameraMove = "dolly-in" | "dolly-out" | "orbit" | "crane" | "static" | "reveal";
export type Animation = "build" | "hold" | "collapse" | "explode" | "play";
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
  | "hill"
  | "vehicle"
  | "flora"
  | "seat";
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
  /** Walk target for a character, [x, z] or [x, y, z]. Ignored by build. */
  to?: number[];
  /** Library id, such as cottage or minifig. Omitted props use the kind's default. */
  asset?: string;
  /** stand keeps the walk or idle pose. sit flexes hips and knees onto a seat. */
  pose?: "stand" | "sit";
  /** Clothing palette id: navy, rust, or moss. Walker figures only. */
  outfit?: string;
}

export type CameraBeatMove = "establish" | "follow" | "close" | "glance";

/** One sample on a continuous camera path. `at` is a fraction of the shot. */
export interface CameraBeat {
  at: number;
  move: CameraBeatMove;
  /** scene, walker, sitter, car, tree, flora, grove, house, tower, lamp, or podium. */
  subject?: string;
  /** Distance multiplier. Above 1 is wider. */
  tightness?: number;
  /** Why the camera is here. One short phrase. Required on every beat. */
  motivation?: string;
}

export interface CameraSpec {
  move?: CameraMove;
  orbitDeg?: number;
  dolly?: number;
  /** Eased path. When present it replaces the single move. */
  path?: CameraBeat[];
}

/** Fractions of the shot, each pair [start, end] in 0..1. */
export interface Beats {
  build?: number[];
  walk?: number[];
  lightsOn?: number[];
  lightsOut?: number[];
}

export interface SceneSpec {
  animation?: Animation;
  seed?: number;
  props?: Prop[];
  ldraw?: string;
  /** Timing for animation "play". Omitted pairs use restrained defaults. */
  beats?: Beats;
  /**
   * Sky samples across the shot, in order. One entry stays put.
   * Several entries are blended by the same clock as the lamps.
   */
  light?: ThemeName[];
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
  /**
   * One sentence: who encounters what, therefore what the picture does.
   * See docs/quality.md. The rules planner fills this. Empty fails eval.
   */
  change?: string;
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
  shape: "studded" | "box" | "round" | "cone";
  voxel?: string;
  emissive?: string;
  transparent?: boolean;
  tag?: string;
  order: number;
  /** 0..1 start within a build, assigned from courses so pieces stagger. */
  delay?: number;
  /** One window uses "fade" so a play shot can turn a single light off. */
  lamp?: "keep" | "fade";
  rig?: "body" | "leg" | "arm" | "wheel" | "thigh" | "shin" | "foot" | "upper-arm" | "forearm" | "hat" | "bag" | "hip-ball" | "knee-ball" | "elbow-ball";
  /** Sit keeps hips and knees flexed instead of walking. */
  pose?: "stand" | "sit";
  /** 0 or 1, opposite sides of a walk cycle. */
  phase?: number;
  /** Local Y of the swing pivot, relative to the block centre. */
  joint?: number;
  rootX?: number;
  rootZ?: number;
  localX?: number;
  localZ?: number;
  goalX?: number;
  goalZ?: number;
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
    car: string;
    bloom: string;
    petal: string;
  };
}
