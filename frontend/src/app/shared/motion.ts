import { Directive, ElementRef, booleanAttribute, effect, inject, input, untracked } from '@angular/core';

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Cursor spotlight (sets --mx/--my for the .card glow) and an optional 3D tilt. */
@Directive({
  standalone: true,
  selector: '[ffSpotlight]',
  host: { '(pointermove)': 'move($event)', '(pointerleave)': 'leave()' },
})
export class SpotlightDirective {
  /** Add the `ffTilt` attribute for the 3D tilt. */
  readonly tilt = input(false, { alias: 'ffTilt', transform: booleanAttribute });
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected move(e: PointerEvent) {
    const b = this.el.getBoundingClientRect();
    const x = e.clientX - b.left, y = e.clientY - b.top;
    this.el.style.setProperty('--mx', `${x}px`);
    this.el.style.setProperty('--my', `${y}px`);
    if (this.tilt() && !reducedMotion() && e.pointerType === 'mouse') {
      this.el.style.transform = `perspective(800px) rotateX(${(y / b.height - 0.5) * -7}deg) rotateY(${(x / b.width - 0.5) * 9}deg) translateY(-4px)`;
    }
  }

  protected leave() { this.el.style.transform = ''; }
}

/** Buttons lean toward the cursor. */
@Directive({
  standalone: true,
  selector: '[ffMagnetic]',
  host: { '(pointermove)': 'move($event)', '(pointerleave)': 'leave()' },
})
export class MagneticDirective {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected move(e: PointerEvent) {
    if (reducedMotion() || e.pointerType !== 'mouse') return;
    const r = this.el.getBoundingClientRect();
    this.el.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.16}px, ${(e.clientY - r.top - r.height / 2) * 0.26}px)`;
  }

  protected leave() { this.el.style.transform = ''; }
}

/** Animated number: counts from the shown value to the new one whenever the input changes. */
@Directive({ standalone: true, selector: '[ffCount]' })
export class CountDirective {
  readonly to = input.required<number>({ alias: 'ffCount' });
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private from = 0;
  private frame = 0;

  constructor() {
    effect(() => {
      const to = this.to();
      untracked(() => this.run(to));
    }, { allowSignalWrites: true });
  }

  private run(to: number) {
    cancelAnimationFrame(this.frame);
    if (reducedMotion() || !Number.isFinite(to)) { this.el.textContent = String(to); this.from = to; return; }
    const from = this.from, t0 = performance.now(), d = 1300;
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / d);
      const v = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 4)));
      this.el.textContent = String(v);
      this.from = v;
      if (p < 1) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
}

/** Short confetti burst from a point (canvas, removed afterwards). */
export function confetti(x = innerWidth / 2, y = innerHeight / 3) {
  if (reducedMotion()) return;
  const c = document.createElement('canvas');
  c.width = innerWidth; c.height = innerHeight;
  c.style.cssText = 'position:fixed;inset:0;z-index:80;pointer-events:none';
  c.setAttribute('aria-hidden', 'true');
  document.body.appendChild(c);
  const ctx = c.getContext('2d');
  if (!ctx) { c.remove(); return; }
  const cols = ['#ff9a3c', '#ffc07a', '#8b6cff', '#4fd6ff', '#34e0a1'];
  const ps = Array.from({ length: 150 }, () => ({
    x, y, vx: (Math.random() - 0.5) * 15, vy: -Math.random() * 15 - 4, r: Math.random() * 6 + 3,
    c: cols[(Math.random() * cols.length) | 0], a: Math.random() * 6,
  }));
  let f = 0;
  const tick = () => {
    ctx.clearRect(0, 0, c.width, c.height);
    for (const p of ps) {
      p.vy += 0.45; p.x += p.vx; p.y += p.vy; p.a += 0.2;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore();
    }
    if (++f < 140) requestAnimationFrame(tick); else c.remove();
  };
  requestAnimationFrame(tick);
}
