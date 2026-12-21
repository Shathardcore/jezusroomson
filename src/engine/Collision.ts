/**
 * Lightweight 2.5D collision: axis-aligned boxes on the XZ plane with a top height.
 * A box lower than `stepHeight` above the player's feet can be stood on (platforms).
 */
export interface AABB {
  x0: number; z0: number; x1: number; z1: number;
  /** Top surface height; Infinity = wall. */
  top: number;
  /** Optional id so worlds can toggle colliders (doors etc). */
  id?: string;
  off?: boolean;
}

export class Collision {
  boxes: AABB[] = [];
  /** Outer bounds (player center must stay inside). */
  bounds = { x0: -1e9, z0: -1e9, x1: 1e9, z1: 1e9 };
  radius = 0.25;
  /** Extra procedural obstacle test (e.g. infinite city): true = blocked. */
  test?: (x: number, z: number, r: number, y: number) => boolean;
  /** Procedural terrain height (overrides the flat 0 floor). */
  groundFn?: (x: number, z: number, y: number) => number;
  /** Max height difference the terrain lets you walk up (with groundFn). */
  terrainStep = 1.05;
  stepHeight = 0.35;
  /**
   * Moving / streamed solids (props, parked cars): call `fn(top)` for every solid that overlaps the
   * circle (x, z, r). top = Infinity is a wall; a finite top can be jumped onto and stood on.
   */
  dyn?: (x: number, z: number, r: number, fn: (top: number) => void) => void;

  add(x0: number, z0: number, x1: number, z1: number, top = Infinity, id?: string): AABB {
    const b: AABB = { x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), top, id };
    this.boxes.push(b);
    return b;
  }
  /** Box centered at (x,z) with size (w,d). */
  addC(x: number, z: number, w: number, d: number, top = Infinity, id?: string): AABB {
    return this.add(x - w / 2, z - d / 2, x + w / 2, z + d / 2, top, id);
  }
  get(id: string): AABB | undefined {
    return this.boxes.find((b) => b.id === id);
  }

  private hits(b: AABB, x: number, z: number, r: number): boolean {
    return !b.off && x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r;
  }
  /** True if the position is not allowed for feet height `y`. */
  blocked(x: number, z: number, y: number): boolean {
    const r = this.radius;
    const B = this.bounds;
    if (x < B.x0 + r || x > B.x1 - r || z < B.z0 + r || z > B.z1 - r) return true;
    if (this.test?.(x, z, r, y)) return true;
    if (this.groundFn && this.groundFn(x, z, y) - y > this.terrainStep) return true;
    for (const b of this.boxes) if (this.hits(b, x, z, r) && b.top > y + this.stepHeight) return true;
    if (this.dyn) {
      let hit = false;
      this.dyn(x, z, r, (top) => { if (top > y + this.stepHeight) hit = true; });
      return hit;
    }
    return false;
  }
  /** Highest walkable surface under the player (0 = floor). */
  ground(x: number, z: number, y: number): number {
    let g = this.groundFn ? this.groundFn(x, z, y) : 0;
    const r = this.radius * 0.6;
    for (const b of this.boxes) if (b.top !== Infinity && this.hits(b, x, z, r) && b.top <= y + this.stepHeight && b.top > g) g = b.top;
    this.dyn?.(x, z, r, (top) => { if (top !== Infinity && top <= y + this.stepHeight && top > g) g = top; });
    return g;
  }
  /** Move with wall sliding. Returns the resolved position. */
  slide(x: number, z: number, nx: number, nz: number, y: number): [number, number] {
    if (!this.blocked(nx, nz, y)) return [nx, nz];
    if (!this.blocked(nx, z, y)) return [nx, z];
    if (!this.blocked(x, nz, y)) return [x, nz];
    return [x, z];
  }
}
