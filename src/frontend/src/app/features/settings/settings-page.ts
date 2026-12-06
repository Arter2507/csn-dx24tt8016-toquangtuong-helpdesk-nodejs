import { Component, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { I18n, Translate } from '../../core/i18n/i18n';
import { Session } from '../../core/auth/session';
import { Preferences } from '../../core/preferences/preferences';
import { SettingsNav } from './settings-nav';
import { ThemeSettings } from './theme-settings';

@Component({
  imports: [FormsModule, RouterLink, Translate, SettingsNav, ThemeSettings],
  templateUrl: './settings-page.html',
})
export class SettingsPage implements OnInit {
  readonly personal = input(false);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  readonly i18n = inject(I18n);
  readonly preferences = inject(Preferences);
  readonly session = inject(Session);
  readonly settingsTab = signal<'general' | 'theme'>('general');

  get base() {
    return this.personal() ? '/help-center' : '/admin-management';
  }

  ngOnInit() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroy)).subscribe((params) => {
      const section = params.get('section');
      if (section === 'numbering' && !this.personal() && this.session.can('settings:numbering')) {
        void this.router.navigateByUrl('/admin-management/categories/employee-numbering', {
          replaceUrl: true,
        });
      } else this.settingsTab.set(section === 'theme' ? 'theme' : 'general');
    });
  }
}
