/** 太空塵：排在看不見的彈性網格上，開火和爆炸會推動它，讓力道看得見。純裝飾，不影響規則。 */
export class Grid {
  private cols = 0;
  private rows = 0;
  private gx = 0;
  private gy = 0;
  /** 每個節點 4 個值：位移 x、y，速度 x、y */
  private d = new Float32Array(0);

  resize(w: number, h: number): void {
    this.cols = Math.max(4, Math.round(w / 48)) + 1;
    this.rows = Math.max(4, Math.round(h / 48)) + 1;
    this.gx = w / (this.cols - 1);
    this.gy = h / (this.rows - 1);
    this.d = new Float32Array(this.cols * this.rows * 4);
  }

  /** 從 (x,y) 往外推；dirX/dirY 是額外的方向性推力 */
  push(x: number, y: number, radius: number, force: number, dirX = 0, dirY = 0): void {
    const c0 = Math.max(1, Math.ceil((x - radius) / this.gx));
    const c1 = Math.min(this.cols - 2, Math.floor((x + radius) / this.gx));
    const r0 = Math.max(1, Math.ceil((y - radius) / this.gy));
    const r1 = Math.min(this.rows - 2, Math.floor((y + radius) / this.gy));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const dx = c * this.gx - x;
        const dy = r * this.gy - y;
        const dist = Math.hypot(dx, dy);
        if (dist > radius) continue;
        const k = 1 - dist / radius;
        const i = (r * this.cols + c) * 4;
        this.d[i + 2]! += ((dx / (dist + 8)) * force + dirX) * k;
        this.d[i + 3]! += ((dy / (dist + 8)) * force + dirY) * k;
      }
    }
  }

  /** 每個畫面呼叫：網格持續往頭目陷下去 */
  pull(x: number, y: number, radius: number, force: number): void {
    this.push(x, y, radius, -force);
  }

  update(dt: number): void {
    const { d, cols, rows } = this;
    const damp = Math.exp(-5.5 * dt);
    for (let r = 1; r < rows - 1; r++) {
      for (let c = 1; c < cols - 1; c++) {
        const i = (r * cols + c) * 4;
        const up = i - cols * 4;
        const dn = i + cols * 4;
        for (let a = 0; a < 2; a++) {
          const pos = d[i + a]!;
          const avg = (d[i - 4 + a]! + d[i + 4 + a]! + d[up + a]! + d[dn + a]!) / 4;
          d[i + 2 + a] = (d[i + 2 + a]! + ((avg - pos) * 170 - pos * 48) * dt) * damp;
        }
      }
    }
    for (let i = 0; i < d.length; i += 4) {
      d[i] = Math.max(-40, Math.min(40, d[i]! + d[i + 2]! * dt));
      d[i + 1] = Math.max(-40, Math.min(40, d[i + 1]! + d[i + 3]! * dt));
    }
  }

  /** 靜止時是很淡的塵點，被推動時拉成短線 */
  draw(ctx: CanvasRenderingContext2D, color: string): void {
    const { d, cols, rows, gx, gy } = this;
    ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    for (const moving of [false, true]) {
      ctx.beginPath();
      for (let r = 1; r < rows - 1; r++) {
        for (let c = 1; c < cols - 1; c++) {
          const i = (r * cols + c) * 4;
          const vx = d[i + 2]!;
          const vy = d[i + 3]!;
          const v = vx * vx + vy * vy;
          if (v > 500 !== moving) continue;
          // 每顆固定偏一點，看不出網格
          const h = Math.imul(i + 11, 0x9e3779b1);
          const x = (c + ((h & 255) / 255 - 0.5) * 0.9) * gx + d[i]! * 1.3;
          const y = (r + (((h >> 8) & 255) / 255 - 0.5) * 0.9) * gy + d[i + 1]! * 1.3;
          const k = moving ? Math.min(0.05, 16 / Math.sqrt(v)) : 0;
          ctx.moveTo(x, y);
          ctx.lineTo(x - vx * k + 0.01, y - vy * k);
        }
      }
      ctx.globalAlpha = moving ? 0.6 : 0.28;
      ctx.lineWidth = moving ? 2.4 : 2;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}
