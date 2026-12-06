import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { I18n, Translate } from '../../core/i18n/i18n';
import { calendarDay } from './calendar-date';

export type DateMode = 'single' | 'multiple' | 'range';
type Level = 'day' | 'month' | 'year';
const modes: DateMode[] = ['single', 'multiple', 'range'];
const weekdays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
let nextId = 0;

function dateAt(year: number, month: number, day = 1) {
  const date = new Date('2000-01-01T12:00:00Z');
  date.setUTCFullYear(year, month, day);
  return date;
}
const iso = (date: Date) => date.toISOString().slice(0, 10);
const display = (day: string) => day.split('-').reverse().join('/');

@Component({
  selector: 'app-unified-date-picker',
  imports: [Translate],
  templateUrl: './unified-date-picker.html',
  styleUrl: './unified-date-picker.css',
})
export class UnifiedDatePicker {
  private readonly i18n = inject(I18n);
  readonly id = 'date-picker-' + ++nextId;
  readonly label = input.required<string>();
  readonly days = input<string[]>([]);
  readonly mode = input<DateMode>('single');
  readonly includeModes = input(false);
  readonly disabled = input(false);
  readonly clearable = input(true);
  readonly min = input('');
  readonly max = input('');
  readonly daysChange = output<string[]>();
  readonly selectionClosed = output<{ changed: boolean; removed: boolean }>();
  readonly dateRemoved = output<void>();
  private picked = false;
  private removed = false;
  readonly modeChange = output<DateMode>();
  readonly today = calendarDay.format(new Date());
  readonly modes = modes;
  readonly weekdays = weekdays;
  readonly level = signal<Level>('day');
  readonly view = signal(
    dateAt(Number(this.today.slice(0, 4)), Number(this.today.slice(5, 7)) - 1),
  );
  readonly year = computed(() => this.view().getUTCFullYear());
  readonly month = computed(() => this.view().getUTCMonth());
  readonly decade = computed(() => Math.floor(this.year() / 10) * 10);
  readonly months = Array.from({ length: 12 }, (_, index) => index);
  readonly years = computed(() => Array.from({ length: 10 }, (_, index) => this.decade() + index));
  readonly hoverDay = signal('');
  readonly open = signal(false);
  readonly text = computed(() =>
    this.days()
      .map(display)
      .join(this.mode() === 'range' ? ' – ' : '; '),
  );
  readonly calendar = computed(() => {
    const first = this.view();
    const offset = (first.getUTCDay() + 6) % 7;
    return Array.from({ length: 42 }, (_, index) => {
      const day = dateAt(this.year(), this.month(), index - offset + 1);
      return {
        iso: iso(day),
        number: day.getUTCDate(),
        outside: day.getUTCMonth() !== this.month(),
      };
    });
  });
  readonly selected = computed(() => new Set(this.days()));
  readonly band = computed(() => {
    if (this.mode() !== 'range') return [];
    const [start, end] = this.days();
    return start && (end || this.hoverDay()) ? [start, end || this.hoverDay()].sort() : [];
  });
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');

  monthName(month: number) {
    if (this.i18n.language() === 'vi')
      return this.i18n.text('date_picker_month_index', { month: month + 1 });
    return new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' }).format(
      dateAt(2000, month),
    );
  }

  toggle(event: ToggleEvent) {
    const opened = event.newState === 'open';
    this.open.set(opened);
    if (!opened) {
      this.selectionClosed.emit({ changed: this.picked, removed: this.removed });
      return;
    }
    this.picked = false;
    this.removed = false;
    this.jump(this.days()[0] || this.today);
    this.level.set('day');
    this.hoverDay.set('');
    this.position();
  }

  position() {
    const panel = this.panel().nativeElement;
    if (!panel.matches(':popover-open')) return;
    const origin = this.trigger().nativeElement.getBoundingClientRect();
    const width = panel.offsetWidth;
    const room = innerHeight - origin.bottom - 10;
    panel.style.left = Math.max(8, Math.min(origin.left, innerWidth - width - 8)) + 'px';
    if (room < 370 && origin.top > room) {
      panel.style.top = 'auto';
      panel.style.bottom = Math.max(8, innerHeight - origin.top + 4) + 'px';
      panel.style.maxHeight = Math.max(120, origin.top - 12) + 'px';
    } else {
      panel.style.bottom = 'auto';
      panel.style.top = Math.max(8, origin.bottom + 4) + 'px';
      panel.style.maxHeight = Math.max(120, room - 4) + 'px';
    }
  }

  close() {
    this.panel().nativeElement.hidePopover();
    this.trigger().nativeElement.focus();
  }

  allowed(day: string) {
    return (!this.min() || day >= this.min()) && (!this.max() || day <= this.max());
  }

  choose(day: string) {
    if (!this.allowed(day)) return;
    this.picked = true;
    if (this.mode() === 'multiple') {
      const next = this.selected().has(day)
        ? this.days().filter((item) => item !== day)
        : [...this.days(), day];
      this.daysChange.emit(next.sort());
    } else if (this.mode() === 'range') {
      const [start, end] = this.days();
      const complete = Boolean(start && !end);
      this.daysChange.emit(complete ? [start, day].sort() : [day]);
      if (complete) this.close();
    } else {
      this.daysChange.emit([day]);
      this.close();
    }
    this.hoverDay.set('');
    this.jump(day);
  }

  remove(day?: string) {
    this.daysChange.emit(day ? this.days().filter((value) => value !== day) : []);
    if (this.open()) {
      this.picked = true;
      this.removed = true;
    } else this.dateRemoved.emit();
  }

  setMode(mode: DateMode) {
    if (mode === this.mode()) return;
    const days = this.days();
    this.modeChange.emit(mode);
    this.daysChange.emit(
      mode === 'single'
        ? days.slice(0, 1)
        : mode === 'range'
          ? days.length > 1
            ? [days[0], days.at(-1)!]
            : []
          : days,
    );
    this.hoverDay.set('');
  }

  private jump(day: string) {
    this.view.set(dateAt(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1));
  }

  move(years: number, months = 0) {
    const date = dateAt(this.year() + years, this.month() + months);
    if (date.getUTCFullYear() >= 1 && date.getUTCFullYear() <= 9999) this.view.set(date);
  }

  pickMonth(month: number) {
    this.view.set(dateAt(this.year(), month));
    this.level.set('day');
  }

  pickYear(year: number) {
    this.view.set(dateAt(year, this.month()));
    this.level.set('month');
  }

  current() {
    this.jump(this.today);
    if (this.level() === 'year') this.level.set('month');
    else if (this.level() === 'month') this.level.set('day');
    else this.choose(this.today);
  }

  keyDay(event: KeyboardEvent, day: string) {
    const days: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    const offset = days[event.key];
    if (!offset) return;
    const date = new Date(day + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() + offset);
    const next = iso(date);
    if (!this.allowed(next)) return;
    event.preventDefault();
    this.jump(next);
    requestAnimationFrame(() =>
      this.panel()
        .nativeElement.querySelector<HTMLElement>('[data-day="' + next + '"]')
        ?.focus(),
    );
  }

  dayLabel(day: string) {
    return display(day);
  }
}
