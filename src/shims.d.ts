declare module "three" {
  // three@0.170's published package has no .d.ts entry. The renderer treats the
  // namespace as a loose API; scene math that must stay typed lives outside this module.
  const THREE: any;
  export = THREE;
}
declare module "three/examples/jsm/geometries/RoundedBoxGeometry.js" {
  export class RoundedBoxGeometry {
    constructor(width?: number, height?: number, depth?: number, segments?: number, radius?: number);
  }
}
declare module "three/examples/jsm/environments/RoomEnvironment.js" {
  export class RoomEnvironment {
    constructor();
  }
}
declare module "three/examples/jsm/loaders/LDrawLoader.js" {
  export class LDrawLoader {
    setPath(path: string): this;
    setMaterials(materials: unknown[]): this;
    preloadMaterials(url: string): Promise<void>;
    parse(text: string, onLoad: (group: any) => void, onError?: (err: unknown) => void): void;
  }
}
