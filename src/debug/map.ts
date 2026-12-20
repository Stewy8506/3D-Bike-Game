import * as THREE from 'three';
import type { World } from '../world/world';
import { rawHeight, R } from '../world/planet';
import { DEG } from '../core/math';

// Debug: an equirectangular map of the planet (height + road) drawn on a 2D
// canvas overlay, for planning the route. Not shipped in the game UI.

export function drawMap(world: World, opts: { lat0?: number; lat1?: number; lon0?: number; lon1?: number; scale?: number; final?: boolean } = {}) {
  const lat0 = opts.lat0 ?? -45, lat1 = opts.lat1 ?? 85, sc = opts.scale ?? 3.2;
  // longitude window (may wrap: lon0 330, lon1 400)
  const lon0 = opts.lon0 ?? 0, lon1 = opts.lon1 ?? 360;
  const W = Math.round((lon1 - lon0) * sc), H = Math.round((lat1 - lat0) * sc);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  cv.style.cssText = 'position:fixed;left:0;top:0;z-index:50;width:100vw;height:auto;image-rendering:pixelated;background:#000';
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const d = new THREE.Vector3();
  for (let y = 0; y < H; y++) {
    const lat = lat1 - (y / sc);
    for (let x = 0; x < W; x++) {
      const lon = lon0 + x / sc;
      d.set(Math.cos(lat * DEG) * Math.sin(lon * DEG), Math.sin(lat * DEG), Math.cos(lat * DEG) * Math.cos(lon * DEG));
      const h = opts.final ? world.heightAt(d) : rawHeight(d);
      let r = 0, g = 0, b = 0;
      if (h < 0) {
        const k = Math.max(0, 1 + h / 8);
        r = 30 * k; g = 90 + 60 * k; b = 140 + 60 * k;
      } else {
        const k = Math.min(1, h / 24);
        // green -> tan -> white
        r = 90 + 150 * k; g = 140 + 90 * k - (k > 0.6 ? 0 : 30 * k); b = 70 + 170 * k * k;
        // contour lines every 2 m
        if (Math.abs((h % 2) - 1) > 0.9) { r *= 0.8; g *= 0.8; b *= 0.8; }
      }
      const o = (y * W + x) * 4;
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const road = world.road;
  const toXY = (p: THREE.Vector3) => {
    const n = p.clone().normalize();
    const lat = Math.asin(n.y) / DEG;
    let lon = Math.atan2(n.x, n.z) / DEG;
    while (lon < lon0) lon += 360;
    while (lon >= lon0 + 360) lon -= 360;
    return [(lon - lon0) * sc, (lat1 - lat) * sc];
  };
  ctx.lineWidth = 2;
  for (let i = 0; i < road.n; i++) {
    const [x0, y0] = toXY(road.dir[i]);
    const [x1, y1] = toXY(road.dir[(i + 1) % road.n]);
    if (Math.abs(x1 - x0) > W / 2) continue;
    const k = Math.abs(road.curv[i]);
    const f = road.flags[i];
    ctx.strokeStyle = f & 1 ? '#00e5ff' : f & 2 ? '#ff00ff' : k > 1 / 9 ? '#ff2020' : k > 1 / 16 ? '#ff9900' : '#222';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  ctx.font = '11px monospace';
  ctx.fillStyle = '#fff';
  const step = sc >= 8 ? 10 : 50;
  for (let i = 0; i < road.n; i += step) {
    const [x, y] = toXY(road.dir[i]);
    ctx.fillText(String(i), x + 3, y - 3);
    ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
  }
  ctx.fillStyle = '#ff0';
  for (const [name, i] of Object.entries(road.named)) {
    const [x, y] = toXY(road.dir[i]);
    ctx.fillText(name, x + 3, y + 10);
  }
  // grid
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  const gs = sc >= 8 ? 5 : 30;
  for (let lon = Math.ceil(lon0 / gs) * gs; lon <= lon1; lon += gs) {
    const x = (lon - lon0) * sc;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    ctx.fillText(String(lon % 360), x + 2, H - 4);
  }
  for (let lat = Math.ceil(lat0 / (gs / 2)) * (gs / 2); lat <= lat1; lat += gs / 2) {
    const y = (lat1 - lat) * sc;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    ctx.fillText(String(lat), 2, y - 2);
  }
  document.body.appendChild(cv);
  void R;
  return cv;
}
