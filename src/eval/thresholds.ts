/** Numbers the eval gate enforces. Change them here and in the README together. */
export const THRESHOLDS = {
  durationSlackS: 0.15,
  /** Glyphs closer to the bottom than this fraction of the frame fail. Target remains 0.22. */
  subtitleMinGapRatio: 0.2,
  subtitleTargetRatio: 0.22,
  crfMax: 18,
  fps: 30,
  sampleWidth: 1080,
  sampleHeight: 1920,
  /** Integrated loudness when narration is present. Silence and clipping fail. */
  loudnessMinLufs: -23,
  loudnessMaxLufs: -12,
  truePeakMaxDbfs: -0.5,
  /** Mean luma below this is treated as an empty frame. */
  blackLuma: 4,
  /** Identical decoded frames in a row. The final tail may sit still. */
  frozenFrames: 15,
  frozenTailS: 0.8,
  jumpStudsPerFrame: 0.25,
  minWalkStuds: 3,
  footDriftStuds: 0.08,
  roofMaxW: 2,
  roofMaxD: 1,
  /** Full 1080×1920 delivery. Over budget warns; over the hard cap fails. */
  fullBudgetS: 300,
  fullHardS: 520,
  /** Truncated or sub-HD fixtures, including CI smoke. */
  shortBudgetS: 120,
  shortHardS: 240,
} as const;

export const MANUAL = [
  "烧录进去的字没有做 OCR。自动检查核对了将要烧录的字符串，并确认亮字落在底部安全区里。缺字要看静帧。",
  "支撑脚在一步之内沿路径的落点由步态函数锁住。腿是一整块直砖，摆动的那只脚会贴地掠过，没有膝关节。",
  "窗灯的亮灭检查的是渲染器共用的灯曲线。画面上那一扇是否读得清楚，要看成片静帧。",
];
