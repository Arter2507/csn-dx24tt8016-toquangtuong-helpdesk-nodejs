import type { Category } from '../categories/interfaces/category';
import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Session } from '../../core/auth/session';
import { I18n, Translate } from '../../core/i18n/i18n';
import { EntityMark } from '../../shared/ui/entity-mark';
import { ColorWheel } from '../../shared/ui/color-wheel';
import { FolderColors } from './folder-colors';
import { PageStepper, pageOf } from '../../shared/ui/page-stepper';

export interface FolderCount {
  categoryId: number;
  categoryName: string;
  categoryCode: string;
  unitId: number;
  unitName: string | null;
  period: string;
  assigneeId: number | null;
  assigneeName: string | null;
  total: number;
  processing: number;
}
export type FolderGroup = 'category' | 'unit' | 'date';
export type FolderScope = Record<string, string>;

interface Folder {
  key: string;
  label: string;
  scope: FolderScope;
  total: number;
  processing: number;
  people: string[];
}

const catalogKey = 'catalogCategoryId';
const yearKey = 'createdYear';
const monthKey = 'createdMonth';

@Component({
  selector: 'app-ticket-folders',
  imports: [FormsModule, RouterLink, Translate, EntityMark, PageStepper, ColorWheel],
  templateUrl: './ticket-folders.html',
})
export class TicketFolders {
  private readonly i18n = inject(I18n);
  readonly session = inject(Session);
  readonly colors = inject(FolderColors);
  readonly coloring = signal('');
  readonly colorDraft = signal('');
  startColor(folder: Folder) {
    this.editing.set('');
    this.colorDraft.set(this.colors.get(folder.key));
    this.coloring.set(folder.key);
  }
  saveColor(key: string, value: string, panel: HTMLElement) {
    this.colors.set(key, value);
    panel.hidePopover();
  }
  readonly group = input.required<FolderGroup>();
  readonly scope = input.required<FolderScope>();
  readonly rows = input.required<FolderCount[]>();
  readonly categories = input.required<Category[]>();
  readonly includeEmpty = input(false);
  readonly unitNames = input.required<Map<number, string>>();
  readonly categoryNames = input.required<Map<number, string>>();
  readonly selected = output<FolderScope>();
  private readonly storageKey = 'helpdesk.ticket-folders:' + (this.session.account()?.id ?? 'demo');
  private readonly custom = signal<Record<string, { pin?: boolean; alias?: string }>>({});
  readonly editing = signal('');
  alias = '';
  readonly page = linkedSignal({
    source: () => [this.group(), this.scope()],
    computation: () => 1,
  });
  readonly folderPage = computed(() => pageOf(this.cards(), this.page(), 8));

  pick(scope: FolderScope) {
    this.page.set(1);
    this.selected.emit(scope);
  }

  positionMenu(event: MouseEvent, menu: HTMLElement) {
    const { right, bottom, top } = (event.currentTarget as HTMLElement).getBoundingClientRect();
    menu.style.left = Math.max(8, right - 224) + 'px';
    menu.style.top = Math.min(bottom + 6, innerHeight - 150) + 'px';
    if (innerHeight - top < 170) menu.style.top = Math.max(8, top - 152) + 'px';
  }

  constructor() {
    try {
      this.custom.set(JSON.parse(localStorage.getItem(this.storageKey) ?? '{}') ?? {});
    } catch {
      /* Folder preferences are optional if browser storage is unavailable. */
    }
  }

  private monthName(period: string) {
    return new Intl.DateTimeFormat(this.i18n.language(), { month: 'long', timeZone: 'UTC' }).format(
      new Date(period + '-01T00:00:00Z'),
    );
  }

  readonly trail = computed(() => {
    const scope = this.scope();
    const category = scope[catalogKey];
    const unit = scope['unitId'];
    const year = scope[yearKey];
    const month = scope[monthKey];
    const base: FolderScope = category
      ? { [catalogKey]: category }
      : unit !== undefined
        ? { unitId: unit }
        : {};
    const items: { label: string; scope: FolderScope }[] = [];
    if (category) {
      items.push({
        label: this.label(
          'category-' + category,
          this.categoryNames().get(+category) ?? '#' + category,
        ),
        scope: base,
      });
    }
    if (unit !== undefined) {
      items.push({
        label: this.label(
          'unit-' + unit,
          this.unitNames().get(+unit) ?? this.i18n.text('org_unassigned_unit'),
        ),
        scope: base,
      });
    }
    const prefix = category
      ? 'category-' + category + '-'
      : unit !== undefined
        ? 'unit-' + unit + '-'
        : 'date-';
    const ownYear = year ?? month?.slice(0, 4);
    if (ownYear)
      items.push({
        label: this.label(prefix + ownYear, ownYear),
        scope: { ...base, [yearKey]: ownYear },
      });
    if (month)
      items.push({ label: this.label(prefix + month, this.monthName(month)), scope: scope });
    return items;
  });

  readonly cards = computed(() => {
    const group = this.group();
    const scope = this.scope();
    if (scope[monthKey]) return [];
    const category = scope[catalogKey];
    const unit = scope['unitId'];
    const year = scope[yearKey];
    const grouped = new Map<string, { folder: Folder; people: Map<number, string> }>();
    if (group === 'category' && !category && this.includeEmpty()) {
      for (const item of this.categories()) {
        if (!item.isActive) continue;
        const key = 'category-' + item.id;
        grouped.set(key, {
          folder: {
            key,
            label: this.label(key, this.categoryNames().get(item.id) ?? item.name),
            scope: { [catalogKey]: String(item.id) },
            total: 0,
            processing: 0,
            people: [],
          },
          people: new Map(),
        });
      }
    }
    for (const row of this.rows()) {
      if (
        (category && row.categoryId !== +category) ||
        (unit !== undefined && row.unitId !== +unit) ||
        (year && !row.period.startsWith(year + '-'))
      )
        continue;
      let key: string, label: string, next: FolderScope;
      if (group === 'category' && !category) {
        key = 'category-' + row.categoryId;
        label = this.categoryNames().get(row.categoryId) ?? row.categoryName;
        next = { [catalogKey]: String(row.categoryId) };
      } else if (group === 'unit' && unit === undefined) {
        key = 'unit-' + row.unitId;
        label = row.unitName ?? this.i18n.text('org_unassigned_unit');
        next = { unitId: String(row.unitId) };
      } else {
        const period = year ? row.period : row.period.slice(0, 4);
        const prefix = category
          ? 'category-' + category + '-'
          : unit !== undefined
            ? 'unit-' + unit + '-'
            : 'date-';
        key = prefix + period;
        label = year ? this.monthName(period) : period;
        next = { ...scope, [year ? monthKey : yearKey]: period };
      }
      let item = grouped.get(key);
      if (!item) {
        item = {
          folder: {
            key,
            label: this.label(key, label),
            scope: next,
            total: 0,
            processing: 0,
            people: [],
          },
          people: new Map(),
        };
        grouped.set(key, item);
      }
      item.folder.total += row.total;
      item.folder.processing += row.processing;
      if (row.assigneeId !== null && row.assigneeName)
        item.people.set(row.assigneeId, row.assigneeName);
    }
    return [...grouped.values()]
      .map(({ folder, people }) => ({ ...folder, people: [...people.values()] }))
      .sort((a, b) => Number(this.pinned(b.key)) - Number(this.pinned(a.key)));
  });

  resetRename(key: string, panel: HTMLElement) {
    if (panel.matches(':popover-open')) return;
    if (this.editing() === key) this.editing.set('');
    if (this.coloring() === key) this.coloring.set('');
  }

  private label(key: string, fallback: string) {
    return this.custom()[key]?.alias || fallback;
  }
  pinned(key: string) {
    return this.custom()[key]?.pin ?? false;
  }
  togglePin(key: string) {
    this.update(key, { pin: !this.pinned(key) });
  }
  startRename(folder: Folder) {
    this.coloring.set('');
    this.alias = this.custom()[folder.key]?.alias ?? '';
    this.editing.set(folder.key);
  }
  rename(key: string) {
    this.update(key, { alias: this.alias.trim().slice(0, 60) });
    this.editing.set('');
  }
  private update(key: string, patch: { pin?: boolean; alias?: string }) {
    this.custom.update((saved) => ({ ...saved, [key]: { ...saved[key], ...patch } }));
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.custom()));
    } catch {
      /* Keep the preference for this visit. */
    }
  }
}
