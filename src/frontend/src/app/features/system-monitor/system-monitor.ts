import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, DestroyRef, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Translate } from '../../core/i18n/i18n';
import { Session } from '../../core/auth/session';

type Level = 'INFO' | 'SUCCESS' | 'WARN' | 'ERROR';
type Filter = 'ALL' | 'INFO' | 'WARN' | 'ERROR';
interface Entry {
  id: number;
  at: number;
  level: Level;
  method?: string;
  endpoint?: string;
  status?: number;
  durationMs?: number;
  event?: string;
}
interface Frame {
  uptimeSeconds: number;
  rssBytes: number;
  cpuPercent: number;
  series: { at: number; count: number }[];
  distribution: Record<'ok' | 'redirect' | 'client' | 'server', number>;
  logs: Entry[];
}

@Component({
  imports: [DatePipe, DecimalPipe, Translate],
  templateUrl: './system-monitor.html',
  styleUrl: './system-monitor.css',
})
export class SystemMonitor {
  private readonly session = inject(Session);
  private readonly destroy = inject(DestroyRef);
  private readonly output = viewChild<ElementRef<HTMLElement>>('output');
  private stream?: EventSource;
  private reconnect?: ReturnType<typeof setTimeout>;
  private scroll?: number;
  private failures = 0;
  readonly frame = signal<Frame | null>(null);
  readonly rows = signal<Entry[]>([]);
  readonly logRows = signal<Entry[]>([]);
  readonly connected = signal(false);
  readonly paused = signal(false);
  readonly filter = signal<Filter>('ALL');
  readonly filters: Filter[] = ['ALL', 'INFO', 'WARN', 'ERROR'];
  readonly groups = ['ok', 'redirect', 'client', 'server'] as const;
  readonly lines = computed(() => this.logRows().filter(row =>
    this.filter() === 'ALL' || row.level === this.filter() || this.filter() === 'INFO' && row.level === 'SUCCESS'));
  readonly requestCount = computed(() => Object.values(this.frame()?.distribution ?? {}).reduce((a, b) => a + b, 0));
  readonly peak = computed(() => Math.max(1, ...(this.frame()?.series.map(row => row.count) ?? [])));
  readonly uptime = computed(() => {
    const seconds = this.frame()?.uptimeSeconds;
    if (seconds == null) return '—';
    const pad = (n: number) => String(n).padStart(2, '0');
    return pad(Math.floor(seconds / 3600)) + ':' + pad(Math.floor(seconds / 60) % 60) + ':' + pad(seconds % 60);
  });

  constructor() {
    this.connect();
    this.destroy.onDestroy(() => {
      this.stream?.close();
      clearTimeout(this.reconnect);
      if (this.scroll !== undefined) cancelAnimationFrame(this.scroll);
    });
  }

  private connect() {
    const stream = this.stream = new EventSource('/api/v1/system-monitor/stream');
    stream.onmessage = ({ data }: MessageEvent<string>) => {
      this.connected.set(true);
      this.failures = 0;
      const frame = JSON.parse(data) as Frame;
      this.frame.set(frame);
      const requests = frame.logs.filter(row => row.status !== undefined);
      if (requests.length) this.rows.update(rows => [...requests.reverse(), ...rows].slice(0, 12));
      if (frame.logs.length) {
        this.logRows.update(rows => [...rows, ...frame.logs].slice(-300));
        this.follow();
      }
    };
    stream.onerror = () => {
      stream.close();
      this.connected.set(false);
      if (this.destroy.destroyed) return;
      this.reconnect = setTimeout(() => {
        this.session.refresh().pipe(takeUntilDestroyed(this.destroy)).subscribe({
          next: account => {
            if (account.role !== 'ADMIN' || account.mustChangePassword) return;
            this.rows.set([]);
            this.logRows.set([]);
            this.connect();
          },
          error: error => {
            if (error.status === 401) this.session.expired();
            else if (!this.destroy.destroyed) this.reconnect = setTimeout(() => this.connect(), 6000);
          },
        });
      }, Math.min(3000 * ++this.failures, 15000));
    };
  }

  togglePause() {
    this.paused.update(value => !value);
    this.follow();
  }

  private follow() {
    if (this.paused() || this.scroll !== undefined) return;
    this.scroll = requestAnimationFrame(() => {
      this.scroll = undefined;
      const node = this.output()?.nativeElement;
      if (node && !this.paused()) node.scrollTop = node.scrollHeight;
    });
  }
}
