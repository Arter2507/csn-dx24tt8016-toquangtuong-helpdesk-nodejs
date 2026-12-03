import { HttpClient, HttpParams } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { finalize } from 'rxjs';
import { ApiResponse } from '../../core/http/api-response';
import { memberRoleLabel, memberRoles } from '../../shared/data/iam';
import { errorKey, Translate } from '../../core/i18n/i18n';
import { Preferences } from '../../core/preferences/preferences';
import { Account, Session } from '../../core/auth/session';
import { calendarDay } from '../../shared/date/calendar-date';
import { UnifiedDatePicker } from '../../shared/date/unified-date-picker';

type Tab = 'details' | 'roles' | 'security';
type Details = {
  birthDate: string;
  bio: string;
};
interface Profile extends Account {
  phone: string;
  work: { department: string; jobTitle: string; location: string };
  details: Partial<Details>;
  avatarMime: string | null;
  roleDescription: string;
}
const url = '/api/v1/profile';

@Component({
  imports: [FormsModule, Translate, UnifiedDatePicker],
  templateUrl: './profile.html',
  styleUrl: './profile.css',
})
export class ProfilePage {
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly preferences = inject(Preferences);
  readonly session = inject(Session);
  readonly avatarDialog = viewChild<ElementRef<HTMLDialogElement>>('avatarDialog');
  readonly tabs: Tab[] = ['details', 'roles', 'security'];
  readonly tab = signal<Tab>('details');
  readonly profile = signal<Profile | null>(null);
  readonly pending = signal(false);
  readonly error = signal('');
  readonly feedback = signal('');
  readonly imageRevision = signal(0);
  readonly draft = {
    fullName: '',
    username: '',
    phone: '',
    birthDate: '',
    bio: '',
  };
  readonly today = calendarDay.format(new Date());
  private original = JSON.stringify(this.draft);
  readonly passwordFields = [
    { field: 'current', label: 'current_password', autocomplete: 'current-password' },
    { field: 'next', label: 'new_password', autocomplete: 'new-password' },
    { field: 'confirmation', label: 'confirm_new_password', autocomplete: 'new-password' },
  ] as const;
  readonly passwords = { current: '', next: '', confirmation: '' };
  readonly visible = { current: false, next: false, confirmation: false };
  readonly passwordError = signal('');
  readonly passwordRules = ['different', 'length', 'complexity', 'match'] as const;
  readonly passwordTouched = { current: false, next: false, confirmation: false };

  passwordChecks() {
    const { current, next, confirmation } = this.passwords;
    return {
      different: !!current && !!next && current !== next,
      length: next.length >= 8 && new TextEncoder().encode(next).length <= 72,
      complexity: /\p{Lu}/u.test(next) && /\p{Ll}/u.test(next) && /[0-9]/.test(next),
      match: !!next && next === confirmation,
    };
  }

  passwordValid() {
    return Object.values(this.passwordChecks()).every(Boolean);
  }

  profileDirty() {
    return JSON.stringify(this.draft) !== this.original;
  }

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroy)).subscribe(() => this.load());
  }

  private get params() {
    const id =
      Number(this.route.snapshot.queryParamMap.get('account')) || this.preferences.account();
    return this.session.mode() === 'demo' ? new HttpParams().set('account', id) : new HttpParams();
  }

  private apply(profile: Profile) {
    this.profile.set(profile);
    Object.assign(this.draft, {
      fullName: profile.fullName,
      username: profile.username ?? '',
      phone: profile.phone,
      birthDate: profile.details.birthDate ?? '',
      bio: profile.details.bio ?? '',
    });
    this.original = JSON.stringify(this.draft);
  }

  load() {
    this.error.set('');
    this.http
      .get<ApiResponse<Profile>>(url, { params: this.params })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: ({ data }) => this.apply(data),
        error: (error) => this.error.set(errorKey(error)),
      });
  }

  closeAvatar() {
    this.avatarDialog()?.nativeElement.close();
  }

  viewAvatar() {
    this.avatarDialog()?.nativeElement.showModal();
  }

  roleLabel(role: string) {
    const memberRole = memberRoles.find((value) => value === role);
    return memberRole ? memberRoleLabel(memberRole) : role;
  }

  avatarUrl(download = false) {
    let params = this.params.set('revision', this.imageRevision());
    if (download) params = params.set('download', '1');
    return url + '/avatar?' + params.toString();
  }

  moveTab(event: KeyboardEvent, current: Tab) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const index =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? this.tabs.length - 1
          : (this.tabs.indexOf(current) + step + this.tabs.length) % this.tabs.length;
    this.tab.set(this.tabs[index]);
    document.getElementById('profile-tab-' + this.tabs[index])?.focus();
  }

  private begin() {
    if (this.pending()) return false;
    this.pending.set(true);
    this.error.set('');
    this.feedback.set('');
    return true;
  }

  save() {
    if (!this.profileDirty() || !this.begin()) return;
    this.http
      .patch<ApiResponse<Profile>>(url, this.draft, { params: this.params })
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.pending.set(false)),
      )
      .subscribe({
        next: ({ data }) => {
          this.apply(data);
          this.session.account.update((account) =>
            account ? { ...account, fullName: data.fullName, username: data.username } : account,
          );
          this.feedback.set('profile_saved');
        },
        error: (error) => this.error.set(errorKey(error)),
      });
  }

  upload(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file || !this.begin()) return;
    const form = new FormData();
    form.append('avatar', file);
    this.http
      .post<void>(url + '/avatar', form, { params: this.params })
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.pending.set(false)),
      )
      .subscribe({
        next: () => {
          this.profile.update((profile) =>
            profile ? { ...profile, avatarMime: file.type } : profile,
          );
          this.imageRevision.update((revision) => revision + 1);
          this.session.avatarRevision.update((revision) => revision + 1);
          this.session.account.update((account) =>
            account ? { ...account, hasAvatar: true } : null,
          );
          this.feedback.set('profile_avatar_saved');
        },
        error: (error) => this.error.set(errorKey(error)),
      });
  }

  password() {
    if (!this.passwordValid() || !this.begin()) return;
    this.passwordError.set('');
    this.session
      .changePassword(this.passwords.current, this.passwords.next)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.pending.set(false)),
      )
      .subscribe({ error: (error) => this.passwordError.set(errorKey(error)) });
  }
}
