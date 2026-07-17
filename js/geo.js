// Geometry utilities: polygon math, ear-clipping triangulation, spatial hash,
// and the street graph the ghosts + traffic navigate on.

export function polygonArea(p) {
  let a = 0;
  for (let i = 0, n = p.length; i < n; i++) {
    const [x1, z1] = p[i], [x2, z2] = p[(i + 1) % n];
    a += x1 * z2 - x2 * z1;
  }
  return a / 2;
}

export function pointInPolygon(x, z, p) {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i], [xj, zj] = p[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// Distance from point to segment; returns {d, px, pz, nx, nz} (closest point + outward normal-ish)
export function segClosest(x, z, x1, z1, x2, z2) {
  const dx = x2 - x1, dz = z2 - z1;
  const len2 = dx * dx + dz * dz || 1e-9;
  let t = ((x - x1) * dx + (z - z1) * dz) / len2;
  t = Math.max(0, Math.min(1, t));
  const px = x1 + t * dx, pz = z1 + t * dz;
  const d = Math.hypot(x - px, z - pz);
  return { d, px, pz, t };
}

// Ear clipping triangulation for simple polygons (handles concave).
export function triangulate(p) {
  const n = p.length;
  if (n < 3) return [];
  const idx = [];
  const V = [];
  const ccw = polygonArea(p) > 0;
  for (let i = 0; i < n; i++) V.push(ccw ? i : n - 1 - i);
  let count = 2 * V.length;
  while (V.length > 2 && count-- > 0) {
    let earFound = false;
    for (let i = 0; i < V.length; i++) {
      const i0 = V[(i + V.length - 1) % V.length], i1 = V[i], i2 = V[(i + 1) % V.length];
      const [ax, az] = p[i0], [bx, bz] = p[i1], [cx, cz] = p[i2];
      const cross = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
      if (cross <= 1e-9) continue; // reflex
      let contains = false;
      for (const vi of V) {
        if (vi === i0 || vi === i1 || vi === i2) continue;
        const [px, pz] = p[vi];
        const d1 = (bx - ax) * (pz - az) - (bz - az) * (px - ax);
        const d2 = (cx - bx) * (pz - bz) - (cz - bz) * (px - bx);
        const d3 = (ax - cx) * (pz - cz) - (az - cz) * (px - cx);
        if (d1 >= 0 && d2 >= 0 && d3 >= 0) { contains = true; break; }
      }
      if (contains) continue;
      idx.push(i0, i1, i2);
      V.splice(i, 1);
      earFound = true;
      break;
    }
    if (!earFound) break; // degenerate; bail with what we have
  }
  return idx;
}

export class SpatialHash {
  constructor(cell = 30) { this.cell = cell; this.map = new Map(); }
  key(cx, cz) { return cx + ':' + cz; }
  insertBBox(minX, minZ, maxX, maxZ, id) {
    const c = this.cell;
    for (let cx = Math.floor(minX / c); cx <= Math.floor(maxX / c); cx++)
      for (let cz = Math.floor(minZ / c); cz <= Math.floor(maxZ / c); cz++) {
        const k = this.key(cx, cz);
        if (!this.map.has(k)) this.map.set(k, []);
        this.map.get(k).push(id);
      }
  }
  query(x, z) { return this.map.get(this.key(Math.floor(x / this.cell), Math.floor(z / this.cell))) || []; }
  queryRadius(x, z, r) {
    const c = this.cell, out = new Set();
    for (let cx = Math.floor((x - r) / c); cx <= Math.floor((x + r) / c); cx++)
      for (let cz = Math.floor((z - r) / c); cz <= Math.floor((z + r) / c); cz++) {
        const arr = this.map.get(this.key(cx, cz));
        if (arr) for (const id of arr) out.add(id);
      }
    return out;
  }
}

// Street graph built from road polylines. Nodes are quantised vertices.
export class StreetGraph {
  constructor() {
    this.nodes = [];        // [{x, z}]
    this.adj = [];          // [[nodeIdx,...]]
    this._lookup = new Map();
  }
  _nodeAt(x, z) {
    const k = Math.round(x * 0.5) + ':' + Math.round(z * 0.5); // ~2m quantise
    let id = this._lookup.get(k);
    if (id === undefined) {
      id = this.nodes.length;
      this.nodes.push({ x, z });
      this.adj.push([]);
      this._lookup.set(k, id);
    }
    return id;
  }
  addPolyline(pts) {
    let prev = null;
    for (const [x, z] of pts) {
      const id = this._nodeAt(x, z);
      if (prev !== null && prev !== id) {
        if (!this.adj[prev].includes(id)) this.adj[prev].push(id);
        if (!this.adj[id].includes(prev)) this.adj[id].push(prev);
      }
      prev = id;
    }
  }
  nearest(x, z) {
    let best = -1, bd = Infinity;
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      const d = (n.x - x) ** 2 + (n.z - z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  // BFS next-step table toward target node — cheap pathfinding for ghost AI.
  bfsFrom(target) {
    const prev = new Int32Array(this.nodes.length).fill(-1);
    const seen = new Uint8Array(this.nodes.length);
    const q = [target];
    seen[target] = 1;
    for (let qi = 0; qi < q.length; qi++) {
      const u = q[qi];
      for (const v of this.adj[u]) if (!seen[v]) { seen[v] = 1; prev[v] = u; q.push(v); }
    }
    return prev; // prev[v] = neighbour of v one step closer to target
  }
}
