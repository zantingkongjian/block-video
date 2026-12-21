/** Script language and bilingual keyword helpers for the rules planner. */

export function looksEnglish(text: string): boolean {
  const cjk = (text.match(/[\u3400-\u9fff]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  return latin > cjk;
}

export function has(text: string, re: RegExp): boolean {
  return re.test(text);
}

export const WALK = /走|停下|\b(?:walk(?:s|ed|ing)?|stroll(?:s|ed|ing)?|hik(?:e|es|ed|ing))\b/i;
export const STOP = /停下|\bstop(?:s|ped|ping)?\b/i;
export const HOUSE = /屋|房子|房屋|家里|回家|小屋|(?<!书)房|\b(?:house|home|cottage|cabin|hut)\b/i;
export const LAMP = /灯|盏|窗|\b(?:lamp|lantern|lamplight|window|lit)\b/i;
export const CITY = /城|大厦|楼群|夜景|\b(?:city|skyline|downtown|skyscraper|horizon)\b/i;
export const TOWER = /塔|\b(?:tower|keep)\b/i;
export const PRODUCT = /产品|相机|发布|新品|方寸|\b(?:product|camera|launch|release|unveil)\b/i;
export const HILL = /山|\b(?:hill|mountain|ridge)\b/i;
export const TREE = /树|林|森|\b(?:tree|trees|forest|woods|grove|oak)\b/i;
export const BIG_TREE = /大树|古树|\b(?:great tree|old tree|broad oak)\b/i;
export const WATER = /水|海|河|湖|\b(?:water|sea|river|lake|pond|ocean)\b/i;
export const PATH = /路|街|方向|\b(?:road|street|path|lane|sidewalk)\b/i;
export const PERSON = /人|他|她|我|你|\b(?:i|you|he|she|we|they|someone|person|people|man|woman|figure)\b/i;
export const CAR = /车|汽车|开车|\b(?:car|cars|vehicle|taxi|drove|driving)\b/i;
export const TALK = /说话|聊天|交谈|\b(?:talk|talks|talking|chat|chats|speak|speaking|conversation)\b/i;
export const OTHER_PERSON = /说话|聊天|交谈|有人|别人|朋友|\b(?:someone|friend|another|listener|companion)\b/i;
export const FLOWER = /花|草|\b(?:flower|flowers|blossom|grass|garden)\b/i;
export const BENCH = /凳|椅|长椅|坐下|休息|饭后|\b(?:bench|chair|sit|sits|sitting|sat)\b/i;
export const STUDY = /书桌|书房|读书|写字|伏案|桌前|\b(?:desk|study|studying|book|books|read|reading|write|writing|notebook)\b/i;
export const COFFEE = /咖啡|茶|桌边|餐桌|\b(?:coffee|tea|cafe|table|mug)\b/i;
export const NIGHT = /夜里|深夜|夜晚|晚上|\b(?:night|midnight|evening)\b/i;
export const PARK = /公园|草地|户外|野外|\b(?:park|nature|meadow|outdoors?)\b/i;
export const STEPS = /步骤|第一步|第二|然后|接着|积木|\b(?:step|steps|first|second|then|next|block|blocks)\b/i;
export const COLLAPSE = /塌|倒掉|碎|炸开|崩|\b(?:collapse|collapses|crumble|explode|fall apart)\b/i;
export const NUMBER_CUE = /件|个|盏|只留|数字|\b(?:one|two|three|four|five|piece|pieces|only)\b/i;
export const LOOK = /看一眼|看一|\b(?:look|glance|see)\b/i;
export const FADE_LAMP = /灭了|这一盏|\b(?:goes out|went out|fade|fades|one lamp)\b/i;
export const VOXEL = /像素|体素|方块世界|沙盒|\b(?:voxel|voxels|pixel|pixels|sandbox)\b/i;
export const OPEN_WALK_BLOCK = /屋|房|家|城|塔|灯|产品|发布|新品|塌|炸|崩|\b(?:house|home|cottage|city|tower|lamp|lantern|product|launch|collapse|explode)\b/i;

export function defaultVoice(text: string): string {
  return looksEnglish(text) ? "en-US-JennyNeural" : "zh-CN-YunxiNeural";
}
