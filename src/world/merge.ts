import * as THREE from 'three';
import { GeoBuilder } from '../geo/builder';
import { castShadow } from '../render/inkMaterial';

/** Collects props into per-cell builders so each cell becomes one culled mesh. */
export class Merger {
  private map = new Map<number, GeoBuilder>();
  constructor(private cell = 48) {}
  key(p: THREE.Vector3) {
    const c = this.cell;
    return ((Math.floor(p.x / c) + 16) * 64 + (Math.floor(p.y / c) + 16)) * 64 + (Math.floor(p.z / c) + 16);
  }
  /** Builder for the cell containing world point p. */
  at(p: THREE.Vector3) {
    const k = this.key(p);
    let b = this.map.get(k);
    if (!b) this.map.set(k, (b = new GeoBuilder()));
    return b;
  }
  get triangles() {
    let n = 0;
    for (const b of this.map.values()) n += b.vertexCount / 3;
    return n;
  }
  flush(group: THREE.Group, material: THREE.Material, name: string) {
    const meshes: THREE.Mesh[] = [];
    for (const b of this.map.values()) {
      if (!b.vertexCount) continue;
      const m = new THREE.Mesh(b.toGeometry(), material);
      m.name = name;
      group.add(castShadow(m));
      meshes.push(m);
    }
    this.map.clear();
    return meshes;
  }
}
