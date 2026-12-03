import { Component, effect, input, output, signal } from '@angular/core';
import { Translate } from '../../core/i18n/i18n';

@Component({
  selector: 'app-color-wheel',
  imports: [Translate],
  template: `
    <div class="wheel-picker">
      <button
        type="button"
        class="color-wheel"
        (pointerdown)="start($event)"
        (pointermove)="move($event)"
        (keydown)="keyboard($event)"
        [attr.aria-label]="'color_wheel' | t"
      >
        <span
          [style.left.%]="point().x"
          [style.top.%]="point().y"
          [style.--swatch-color]="color()"
        ></span>
      </button>
      <label class="field"
        >{{ 'color_lightness' | t }}
        <input
          type="range"
          min="0"
          max="100"
          [value]="lightness()"
          (input)="setLightness(+$any($event.target).value)"
        />
      </label>
      <label class="field"
        >{{ 'color_hex' | t }}
        <input type="text" maxlength="7" [value]="color()" (change)="setHex($any($event.target))" />
      </label>
    </div>
  `,
  styles: `
    .wheel-picker {
      display: grid;
      gap: 0.45rem;
      padding: 0.35rem;
    }
    .color-wheel {
      position: relative;
      inline-size: 8.5rem;
      max-inline-size: 100%;
      aspect-ratio: 1;
      padding: 0;
      margin-inline: auto;
      border: 1px solid var(--ds-border);
      border-radius: 50%;
      --wheel-fill:
        radial-gradient(circle closest-side, white, transparent),
        conic-gradient(from 90deg, red, yellow, lime, cyan, blue, magenta, red);
      background: var(--wheel-fill);
      touch-action: none;
      cursor: crosshair;
    }
    .color-wheel:is(:hover, :focus-visible) {
      background: var(--wheel-fill);
      box-shadow:
        0 0 0 2px var(--ds-surface),
        0 0 0 4px var(--ds-field-border);
      transform: scale(1.03);
    }
    .color-wheel {
      transition: transform 150ms ease;
    }
    .color-wheel span {
      background-color: var(--swatch-color);
      position: absolute;
      width: 12px;
      height: 12px;
      border: 2px solid white;
      outline: 1px solid #192739;
      border-radius: 50%;
      transform: translate(-50%, -50%);
      pointer-events: none;
    }
  `,
})
export class ColorWheel {
  readonly color = input.required<string>();
  readonly changed = output<string>();
  hue = 0;
  saturation = 0;
  readonly lightness = signal(50);
  readonly point = signal({ x: 50, y: 50 });

  constructor() {
    effect(() => this.read(this.color()));
  }

  private read(color: string) {
    if (!/^#[0-9a-f]{6}$/i.test(color)) return;
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b),
      gap = max - min,
      l = (max + min) / 2;
    if (gap) {
      const section = max === r ? (g - b) / gap : max === g ? 2 + (b - r) / gap : 4 + (r - g) / gap;
      this.hue = (section * 60 + 360) % 360;
    }
    this.saturation = gap ? gap / (1 - Math.abs(2 * l - 1)) : 0;
    this.lightness.set(Math.round(l * 100));
    this.position();
  }

  private position() {
    const angle = (this.hue * Math.PI) / 180;
    this.point.set({
      x: 50 + Math.cos(angle) * this.saturation * 47,
      y: 50 + Math.sin(angle) * this.saturation * 47,
    });
  }

  emit() {
    this.position();
    const l = this.lightness() / 100;
    const a = this.saturation * Math.min(l, 1 - l);
    this.changed.emit(
      '#' +
        [0, 8, 4]
          .map((n) => {
            const k = (n + this.hue / 30) % 12;
            return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
              .toString(16)
              .padStart(2, '0');
          })
          .join(''),
    );
  }

  start(event: PointerEvent) {
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.pick(event);
  }
  move(event: PointerEvent) {
    if ((event.currentTarget as HTMLElement).hasPointerCapture(event.pointerId)) this.pick(event);
  }
  private pick(event: PointerEvent) {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const x = event.clientX - box.left - box.width / 2,
      y = event.clientY - box.top - box.height / 2;
    this.hue = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    this.saturation = Math.min(1, Math.hypot(x, y) / (box.width / 2));
    this.emit();
  }
  keyboard(event: KeyboardEvent) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      this.hue = (this.hue + (event.key === 'ArrowLeft' ? 355 : 5)) % 360;
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      this.saturation = Math.max(
        0,
        Math.min(1, this.saturation + (event.key === 'ArrowUp' ? 0.05 : -0.05)),
      );
    } else return;
    event.preventDefault();
    this.emit();
  }
  setLightness(value: number) {
    this.lightness.set(value);
    this.emit();
  }
  setHex(field: HTMLInputElement) {
    const value = field.value.trim();
    if (/^#[0-9a-f]{6}$/i.test(value)) this.changed.emit(value);
    else field.value = this.color();
  }
}
