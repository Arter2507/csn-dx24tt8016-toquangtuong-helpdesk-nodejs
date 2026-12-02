import { Injectable, inject, signal } from '@angular/core';
import { Session } from '../../core/auth/session';

const valid = /^#[0-9a-f]{6}$/i;
const initial: Record<string, string> = {
  'category-1': '#277d64',
  'category-2': '#3470bc',
  'category-3': '#7354a5',
  'category-4': '#9e5b22',
};

function colorFor(key: string) {
  if (initial[key]) return initial[key];
  let hash = 0;
  for (const letter of key) hash = (Math.imul(hash, 31) + letter.codePointAt(0)!) >>> 0;
  const hue = ((hash * 137.508) % 360) / 360;
  return (
    '#' +
    [0, 8, 4]
      .map((offset) => {
        const k = (offset + hue * 12) % 12;
        return Math.round(255 * (0.43 - 0.24 * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
          .toString(16)
          .padStart(2, '0');
      })
      .join('')
  );
}

@Injectable({ providedIn: 'root' })
export class FolderColors {
  private readonly session = inject(Session);
  private readonly changed = signal(0);
  private readonly saved = new Map<string, Record<string, string>>();

  private preferences() {
    const key = 'helpdesk.folder-colors:' + (this.session.account()?.id ?? 'demo');
    if (!this.saved.has(key)) {
      try {
        this.saved.set(key, JSON.parse(localStorage.getItem(key) ?? '{}') ?? {});
      } catch {
        this.saved.set(key, {});
      }
    }
    return { key, rows: this.saved.get(key)! };
  }

  get(folder: string) {
    this.changed();
    const { rows } = this.preferences();
    const override = rows[folder];
    return valid.test(override ?? '') ? override : colorFor(folder);
  }

  set(folder: string, color: string) {
    const { key, rows } = this.preferences();
    if (valid.test(color)) rows[folder] = color;
    else delete rows[folder];
    this.changed.update((version) => version + 1);
    try {
      localStorage.setItem(key, JSON.stringify(rows));
    } catch {
      /* Keep the color for this visit. */
    }
  }
}
