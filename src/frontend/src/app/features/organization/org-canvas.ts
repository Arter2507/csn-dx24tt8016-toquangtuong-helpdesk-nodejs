import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { I18n, Translate } from '../../core/i18n/i18n';
import { downloadFile, printDocument } from '../../shared/ui/file-export';

@Component({
  selector: 'app-org-canvas',
  imports: [Translate],
  template: `
    <div class="org-canvas-frame">
      <div class="org-canvas-tools" role="group" [attr.aria-label]="'hierarchy_graph' | t">
        <button
          type="button"
          class="secondary"
          (click)="zoom(1 / 1.2)"
          [attr.aria-label]="'canvas_zoom_out' | t"
        >
          −
        </button>
        <output>{{ percent() }}%</output>
        <button
          type="button"
          class="secondary"
          (click)="zoom(1.2)"
          [attr.aria-label]="'canvas_zoom_in' | t"
        >
          +
        </button>
        <button type="button" class="text-button" (click)="fit()">{{ 'canvas_fit' | t }}</button>
        <button type="button" class="text-button" (click)="export('png')">PNG</button>
        <button type="button" class="text-button" (click)="export('pdf')">PDF</button>
      </div>
      <div
        #viewport
        class="org-chart-scroll org-canvas"
        [class.dragging]="dragging()"
        tabindex="0"
        role="region"
        [attr.aria-label]="'hierarchy_graph' | t"
        (wheel)="onWheel($event)"
        (pointerdown)="start($event)"
        (pointermove)="drag($event)"
        (pointerup)="stop()"
        (pointercancel)="stop()"
        (lostpointercapture)="stop()"
        (keydown)="onKey($event)"
      >
        <div #stage class="org-canvas-stage" [style.transform]="transform()"><ng-content /></div>
      </div>
    </div>
    @if (failed()) {
      <p class="notice error" role="alert">{{ 'org_export_failed' | t }}</p>
    }
  `,
})
export class OrgCanvas implements AfterViewInit {
  private readonly viewport = viewChild.required<ElementRef<HTMLElement>>('viewport');
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly destroy = inject(DestroyRef);
  private readonly i18n = inject(I18n);
  readonly failed = signal(false);
  readonly percent = signal(100);
  readonly dragging = signal(false);
  readonly transform = signal('');
  private scale = 1;
  private x = 0;
  private y = 0;
  private anchor: { id: number; x: number; y: number; left: number; top: number } | null = null;

  ngAfterViewInit() {
    const frame = requestAnimationFrame(() => this.fit());
    this.destroy.onDestroy(() => cancelAnimationFrame(frame));
  }

  private render() {
    this.percent.set(Math.round(this.scale * 100));
    this.transform.set('translate(' + this.x + 'px,' + this.y + 'px) scale(' + this.scale + ')');
  }

  fit() {
    const viewport = this.viewport().nativeElement;
    const stage = this.stage().nativeElement;
    if (!stage.offsetWidth || !stage.offsetHeight) return;
    this.scale = Math.max(
      0.025,
      Math.min(
        1,
        (viewport.clientWidth - 32) / stage.offsetWidth,
        (viewport.clientHeight - 90) / stage.offsetHeight,
      ),
    );
    this.x = (viewport.clientWidth - stage.offsetWidth * this.scale) / 2;
    this.y = Math.max(16, (viewport.clientHeight - stage.offsetHeight * this.scale) / 2);
    this.render();
  }

  zoom(multiplier: number, at?: { x: number; y: number }) {
    const viewport = this.viewport().nativeElement;
    const point = at ?? { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 };
    const scale = Math.min(3, Math.max(Math.min(this.scale, 0.18), this.scale * multiplier));
    const change = scale / this.scale;
    this.x = point.x - (point.x - this.x) * change;
    this.y = point.y - (point.y - this.y) * change;
    this.scale = scale;
    this.render();
  }

  export(format: 'png' | 'pdf') {
    this.failed.set(false);
    const stage = this.stage().nativeElement;
    const nodes = [...stage.querySelectorAll<HTMLElement>('.org-chart-node')];
    if (!nodes.length) return;
    const origin = stage.getBoundingClientRect();
    const margin = 24;
    const width = stage.offsetWidth + margin * 2;
    const height = stage.offsetHeight + margin * 2;
    const scale = Math.min(
      2,
      7600 / Math.max(width, height),
      Math.sqrt(16000000 / (width * height)),
    );
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      this.failed.set(true);
      return;
    }
    ctx.scale(scale, scale);
    ctx.fillStyle = '#f1f5fb';
    ctx.fillRect(0, 0, width, height);
    const bounds = new Map(
      nodes.map((node) => {
        const box = node.getBoundingClientRect();
        return [
          node,
          {
            x: (box.left - origin.left) / this.scale + margin,
            y: (box.top - origin.top) / this.scale + margin,
            width: box.width / this.scale,
            height: box.height / this.scale,
          },
        ];
      }),
    );
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#6e8bad';
    for (const [node, box] of bounds) {
      const parent = node.parentElement?.parentElement
        ?.closest('li')
        ?.querySelector<HTMLElement>(':scope > .org-chart-node');
      const above = parent && bounds.get(parent);
      if (!above) continue;
      const x = above.x + above.width / 2;
      const y = above.y + above.height;
      const mid = (box.y + y) / 2;
      const target = box.x + box.width / 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, mid);
      ctx.lineTo(target, mid);
      ctx.lineTo(target, box.y);
      ctx.stroke();
    }
    for (const [node, box] of bounds) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#bdcde0';
      ctx.beginPath();
      ctx.roundRect(box.x, box.y, box.width, box.height, 9);
      ctx.fill();
      ctx.stroke();
      if (node.classList.contains('org-chart-unit')) {
        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(box.x + 8, box.y + 3, box.width - 16, 3);
      }
      ctx.fillStyle = '#172d49';
      ctx.font = 'bold 14px Arial';
      ctx.fillText(
        node.querySelector('.chart-name')?.textContent?.trim() ?? '',
        box.x + 12,
        box.y + 25,
        box.width - 24,
      );
      ctx.fillStyle = '#455d78';
      ctx.font = '12px Arial';
      ctx.fillText(
        node.querySelector('.chart-meta')?.textContent?.trim().replace(/\s+/g, ' ') ?? '',
        box.x + 12,
        box.y + 45,
        box.width - 24,
      );
    }
    if (format === 'pdf') {
      printDocument(this.i18n.text('hierarchy_graph'), (doc) => {
        const image = doc.createElement('img');
        image.src = canvas.toDataURL('image/png');
        image.alt = this.i18n.text('hierarchy_graph');
        doc.body.append(image);
      });
    } else {
      canvas.toBlob((blob) =>
        blob ? downloadFile(blob, 'organization-chart.png') : this.failed.set(true),
      );
    }
  }

  onWheel(event: WheelEvent) {
    event.preventDefault();
    const bounds = this.viewport().nativeElement.getBoundingClientRect();
    this.zoom(event.deltaY > 0 ? 0.9 : 1 / 0.9, {
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
    });
  }

  start(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0 || (event.target as Element).closest('button,a'))
      return;
    this.viewport().nativeElement.setPointerCapture(event.pointerId);
    this.anchor = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: this.x,
      top: this.y,
    };
    this.dragging.set(true);
  }

  drag(event: PointerEvent) {
    const anchor = this.anchor;
    if (!anchor || anchor.id !== event.pointerId) return;
    this.x = anchor.left + event.clientX - anchor.x;
    this.y = anchor.top + event.clientY - anchor.y;
    this.render();
  }

  stop() {
    this.anchor = null;
    this.dragging.set(false);
  }

  onKey(event: KeyboardEvent) {
    if (event.target !== this.viewport().nativeElement) return;
    const offsets: Record<string, [number, number]> = {
      ArrowLeft: [40, 0],
      ArrowRight: [-40, 0],
      ArrowUp: [0, 40],
      ArrowDown: [0, -40],
    };
    const offset = offsets[event.key];
    if (!offset) return;
    event.preventDefault();
    this.x += offset[0];
    this.y += offset[1];
    this.render();
  }
}
