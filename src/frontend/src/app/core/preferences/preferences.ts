import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, concatMap, EMPTY, Subject } from 'rxjs';
import { Session } from '../auth/session';
import type { ApiResponse } from '../http/api-response';
import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { Palette, palettes, skies, skyUrl } from './palettes';

export type Theme = 'light' | 'dark';
type Appearance = Theme | 'system';

function savedAppearance(): Appearance {
  const stored = localStorage.getItem('helpdesk.theme');
  return stored === 'dark' || stored === 'system' ? stored : 'light';
}

function savedPalette(): Palette {
  const value = localStorage.getItem('helpdesk.palette');
  return value === 'glass' || value === 'none' ? value : (palettes.find((palette) => palette === value) ?? 'navy');
}

function savedSky(theme: Theme) {
  const value = Number(localStorage.getItem('helpdesk.sky.' + theme));
  return skies[theme].includes(value) ? value : 1;
}

interface AccountTheme {
  appearance: Appearance;
  palette: Palette;
  lightSky: number;
  darkSky: number;
}

@Injectable({ providedIn: 'root' })
export class Preferences {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly themeWrites = new Subject<{ id: number; theme: AccountTheme }>();
  private readonly saved = signal<{ id: number; snapshot: string } | null>(null);
  private readonly themeUrl = '/api/v1/profile/theme';
  readonly themeSaveFailed = signal(false);
  private readonly systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
  private readonly systemDark = signal(this.systemTheme.matches);
  readonly appearance = signal<Appearance>(savedAppearance());
  readonly theme = computed<Theme>(() => {
    const appearance = this.appearance();
    return appearance === 'system' ? (this.systemDark() ? 'dark' : 'light') : appearance;
  });
  readonly account = signal(Number(localStorage.getItem('tram-meo.account')) || 1);
  readonly palette = signal<Palette>(savedPalette());
  readonly sky = { light: signal(savedSky('light')), dark: signal(savedSky('dark')) };
  readonly reducedMotion = signal(localStorage.getItem('tram-meo.reduce-motion') === 'true');
  readonly notificationToasts = signal(
    localStorage.getItem('tram-meo.notification-toasts') !== 'off',
  );

  private get currentTheme(): AccountTheme {
    return {
      appearance: this.appearance(), palette: this.palette(),
      lightSky: this.sky.light(), darkSky: this.sky.dark(),
    };
  }

  constructor() {
    this.themeWrites.pipe(
      concatMap(({ id, theme }) =>
        this.session.account()?.id !== id ? EMPTY : this.http.put<void>(this.themeUrl, theme).pipe(
          catchError(() => { this.themeSaveFailed.set(true); return EMPTY; }),
        ),
      ),
      takeUntilDestroyed(),
    ).subscribe(() => this.themeSaveFailed.set(false));

    effect((onCleanup) => {
      const account = this.session.account();
      this.saved.set(null);
      this.themeSaveFailed.set(false);
      this.appearance.set(savedAppearance());
      this.palette.set(savedPalette());
      this.sky.light.set(savedSky('light'));
      this.sky.dark.set(savedSky('dark'));
      if (!account?.organizationId || account.mustChangePassword) return;
      const subscription = this.http.get<ApiResponse<AccountTheme | null>>(this.themeUrl).subscribe({
        next: ({ data }) => {
          this.appearance.set(data?.appearance ?? 'light');
          this.palette.set(data?.palette ?? savedPalette());
          this.sky.light.set(data?.lightSky ?? 1);
          this.sky.dark.set(data?.darkSky ?? 1);
          this.saved.set({ id: account.id, snapshot: JSON.stringify(this.currentTheme) });
        },
        error: () => {
          this.themeSaveFailed.set(true);
          this.saved.set({ id: account.id, snapshot: JSON.stringify(this.currentTheme) });
        },
      });
      onCleanup(() => subscription.unsubscribe());
    });

    effect(() => {
      const id = this.session.account()?.id;
      const theme = this.currentTheme;
      const previous = this.saved();
      if (id == null || previous?.id !== id) return;
      const snapshot = JSON.stringify(theme);
      if (previous.snapshot === snapshot) return;
      this.saved.set({ id, snapshot });
      this.themeWrites.next({ id, theme });
    });
    const updateTheme = (event: MediaQueryListEvent) => this.systemDark.set(event.matches);
    this.systemTheme.addEventListener('change', updateTheme);
    inject(DestroyRef).onDestroy(() => this.systemTheme.removeEventListener('change', updateTheme));

    effect(() => {
      document.documentElement.dataset['theme'] = this.theme();
      if (!this.session.account()) localStorage.setItem('helpdesk.theme', this.appearance());
    });
    effect(() => {
      const root = document.documentElement;
      const palette = this.palette();
      const theme = this.theme();
      root.dataset['palette'] = palette;
      if (!this.session.account()) {
        localStorage.setItem('helpdesk.palette', palette);
        localStorage.setItem('helpdesk.sky.light', String(this.sky.light()));
        localStorage.setItem('helpdesk.sky.dark', String(this.sky.dark()));
      }
      if (palette === 'glass')
        root.style.setProperty('--sky-background', `url("${skyUrl(theme, this.sky[theme]())}")`);
      else root.style.removeProperty('--sky-background');
    });
    effect(() => {
      const reduced = this.reducedMotion();
      document.documentElement.classList.toggle('reduce-motion', reduced);
      localStorage.setItem('tram-meo.reduce-motion', String(reduced));
    });
    effect(() => localStorage.setItem('tram-meo.account', String(this.account())));
    effect(() =>
      localStorage.setItem(
        'tram-meo.notification-toasts',
        this.notificationToasts() ? 'on' : 'off',
      ),
    );
  }
}
