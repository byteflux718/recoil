import type { Input } from '../sim/types.ts';

const DEAD_ZONE = 9;
const STICK = 64;
/** 放開時離中心這麼近就取消蓄力 */
const CANCEL = 16;

/**
 * 滑鼠：指哪打哪，左鍵連射、右鍵或空白鍵重擊。
 * 觸控：按下的地方是搖桿中心，往哪拖就往哪開槍，手指不會擋住船；第二指是重擊。
 */
export class Controls {
  touch = false;
  mouse = { x: 0, y: 0, seen: false };
  stick: { id: number; ox: number; oy: number; x: number; y: number } | null = null;
  private fire = false;
  private aim = 0;
  /** 目前壓著重擊的來源（滑鼠右鍵、空白鍵、各根手指） */
  private heavy = new Set<string>();
  /** 按下又放開比一個畫面還快時，仍保留一次 */
  private heavyTap = false;
  /** 重錘：手指拖回中心才放開，代表不想開砲 */
  private cancel = false;
  private onTouchChange: () => void;

  constructor(surface: HTMLElement, heavyButton: HTMLElement, onTouchChange: () => void) {
    this.onTouchChange = onTouchChange;
    surface.addEventListener('pointerdown', (e) => this.down(e, surface));
    surface.addEventListener('pointermove', (e) => this.move(e));
    for (const t of ['pointerup', 'pointercancel'] as const) {
      surface.addEventListener(t, (e) => this.up(e, t === 'pointercancel'));
      heavyButton.addEventListener(t, (e) => this.releaseHeavy(`p${e.pointerId}`));
    }
    heavyButton.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.setTouch(e.pointerType !== 'mouse');
      this.pressHeavy(`p${e.pointerId}`);
    });
    // 成績圖和分享文字要能長按存檔、複製
    window.addEventListener('contextmenu', (e) => {
      if (!(e.target as Element).closest?.('#s-img, #s-text, #set-code')) e.preventDefault();
    });
  }

  /** 正按著開火或重擊 */
  get busy(): boolean {
    return this.fire || this.heavy.size > 0 || this.heavyTap;
  }

  private setTouch(v: boolean): void {
    if (v === this.touch) return;
    this.touch = v;
    this.onTouchChange();
  }

  pressHeavy(source: string): void {
    this.heavy.add(source);
    this.heavyTap = true;
  }

  releaseHeavy(source: string): void {
    this.heavy.delete(source);
  }

  private down(e: PointerEvent, surface: HTMLElement): void {
    e.preventDefault();
    try {
      surface.setPointerCapture(e.pointerId);
    } catch {
      // 指標可能已經放開
    }
    this.setTouch(e.pointerType === 'touch');
    if (!this.touch) this.readMouse(e);
    else if (!this.stick) this.stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
    else this.pressHeavy(`p${e.pointerId}`);
  }

  private move(e: PointerEvent): void {
    if (e.pointerType !== 'touch') {
      this.setTouch(false);
      this.readMouse(e);
      return;
    }
    const s = this.stick;
    if (!s || s.id !== e.pointerId) return;
    s.x = e.clientX;
    s.y = e.clientY;
    const dx = s.x - s.ox;
    const dy = s.y - s.oy;
    const d = Math.hypot(dx, dy);
    if (d < DEAD_ZONE) return;
    this.aim = Math.atan2(dy, dx);
    this.fire = true;
    // 拖太遠時中心跟著走，反方向一拉就能立刻掉頭
    if (d > STICK) {
      s.ox = s.x - (dx / d) * STICK;
      s.oy = s.y - (dy / d) * STICK;
    }
  }

  private up(e: PointerEvent, aborted: boolean): void {
    if (e.pointerType !== 'touch') {
      this.readMouse(e);
      return;
    }
    if (this.stick?.id === e.pointerId) {
      const { ox, oy, x, y } = this.stick;
      this.cancel = aborted || Math.hypot(x - ox, y - oy) < CANCEL;
      this.stick = null;
      this.fire = false;
    }
    this.releaseHeavy(`p${e.pointerId}`);
  }

  private readMouse(e: PointerEvent): void {
    this.mouse = { x: e.clientX, y: e.clientY, seen: true };
    this.fire = (e.buttons & 1) !== 0;
    if (e.buttons & 2) {
      if (!this.heavy.has('mouse')) this.pressHeavy('mouse');
    } else this.releaseHeavy('mouse');
  }

  /** 暫停、死亡、失去焦點時放開所有按鍵 */
  release(): void {
    this.fire = false;
    this.stick = null;
    this.heavy.clear();
    this.heavyTap = this.cancel = false;
  }

  /** 選卡時放掉重擊，但保留正按著的連射，選完能接著打 */
  dropHeavy(): void {
    this.heavy.clear();
    this.heavyTap = this.cancel = false;
  }

  /** 游標在別的元素上移動時，同步準星位置 */
  point(x: number, y: number): void {
    this.mouse = { x, y, seen: true };
  }

  /** ship 是船在螢幕上的位置 */
  read(ship: { x: number; y: number }): Input {
    if (!this.touch && this.mouse.seen) {
      const dx = this.mouse.x - ship.x;
      const dy = this.mouse.y - ship.y;
      // 游標幾乎疊在船上時方向會亂跳，沿用上一個方向
      if (dx * dx + dy * dy > 36) this.aim = Math.atan2(dy, dx);
    }
    return { aim: this.aim, fire: this.fire, heavy: this.heavy.size > 0 || this.heavyTap, cancel: this.cancel };
  }

  /** 模擬至少跑過一步後呼叫，清掉短按的保留 */
  consumed(): void {
    this.heavyTap = this.cancel = false;
  }
}
