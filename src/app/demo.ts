import { addEnemy } from '../sim/combat.ts';
import type { Input, World } from '../sim/types.ts';
import type { ShipId } from '../sim/ships.ts';
import { thrustNow } from '../sim/handling.ts';
import { createWorld } from '../sim/world.ts';

export interface Rect {
  x: number; y: number; w: number; h: number;
}

/** 開始畫面的示範：用真正的遊戲規則，讓船靠開槍左右來回，順便打掉靶子。 */
export class Demo {
  world: World;
  private side = -1;
  private wait = 0.5;
  private stage: Rect;

  constructor(w: number, h: number, stage: Rect, ship: ShipId) {
    this.world = createWorld(1, w, h, true, { ship });
    this.stage = stage;
    const p = this.world.player;
    p.x = p.px = stage.x + stage.w * 0.72;
    p.y = p.py = this.midY();
    p.heavyCd = 0;
  }

  setStage(stage: Rect): void {
    this.stage = stage;
  }

  private midY(): number {
    return this.stage.y + this.stage.h * 0.58;
  }

  input(dt: number): Input {
    const { world: w, stage } = this;
    const p = w.player;
    const reach = Math.min(stage.w * 0.26, 210);
    const tx = stage.x + stage.w / 2 + this.side * reach;
    const dx = tx - p.x;
    const idle: Input = { aim: this.aim(), fire: false, heavy: false };

    if (this.wait > 0) {
      this.wait -= dt;
      if (this.wait <= 0) {
        // 靶子放在開火的那一側，展示「攻擊」和「移動」是同一件事
        const e = addEnemy(w, 'seeker', p.x - this.side * 215, this.midY());
        e.angle = this.side < 0 ? Math.PI : 0;
        e.hp = 4;
      }
      return idle;
    }
    // 靶子是裝飾：不追人
    for (const e of w.enemies) {
      e.vx = 0;
      e.vy = 0;
    }
    // 剩下的距離剛好夠煞車時就算到了
    const brake = (p.vx * p.vx) / (2 * thrustNow(w));
    const arrived = dx * this.side < brake;
    if (arrived) {
      // 反向開槍煞車，停住後換邊
      if (p.vx * this.side > 45) return { ...idle, aim: this.side > 0 ? 0 : Math.PI, fire: this.trigger() };
      this.side *= -1;
      this.wait = 0.75;
      w.enemies = [];
      return idle;
    }
    return { ...idle, fire: this.trigger() };
  }

  /** 重錘蓄滿就放開 */
  private trigger(): boolean {
    return this.world.player.wind < 1;
  }

  /** 往目標的反方向瞄，並修正上下偏移 */
  private aim(): number {
    const p = this.world.player;
    const dy = this.midY() - p.y - p.vy * 0.3;
    return Math.atan2(-Math.max(-0.35, Math.min(0.35, dy / 90)), -this.side);
  }
}
