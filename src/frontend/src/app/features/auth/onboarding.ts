import { PasswordField } from '../../shared/ui/password-field';
import { HttpClient } from '@angular/common/http';
import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { errorKey, Translate } from '../../core/i18n/i18n';
import { Session } from '../../core/auth/session';

@Component({
  imports: [PasswordField, FormsModule, RouterLink, Translate],
  templateUrl: './onboarding.html',
})
export class Onboarding {
  readonly mode = input.required<'register' | 'activate' | 'pending'>();
  private readonly session = inject(Session);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly parameters = new URLSearchParams(inject(ActivatedRoute).snapshot.fragment ?? '');
  readonly token = this.parameters.get('token') ?? '';
  readonly temporary = this.parameters.get('temporary') === '1';
  readonly validToken = /^[a-f0-9]{64}$/.test(this.token);
  readonly busy = signal(false);
  readonly completed = signal(false);
  readonly error = signal('');
  fullName = '';
  email = '';
  password = '';
  confirmPassword = '';

  submit() {
    if (this.busy()) return;
    if (this.mode() === 'register' && this.password !== this.confirmPassword) {
      this.error.set('password_mismatch');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    const activation = this.mode() === 'activate';
    const request = activation
      ? { token: this.token, ...(this.temporary ? {} : { password: this.password }) }
      : {
          fullName: this.fullName.trim(),
          email: this.email.trim(),
          password: this.password,
        };
    this.http
      .post('/api/v1/auth/' + this.mode(), request)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => {
          this.password = '';
          this.confirmPassword = '';
          if (activation && this.temporary) {
            this.session.expired(false);
            void this.router.navigate(['/login'], { replaceUrl: true, queryParams: { activated: '1' } });
            return;
          }
          this.completed.set(true);
        },
        error: (error) => this.error.set(errorKey(error, 'sign_in_unavailable')),
      });
  }

  signOut() {
    this.busy.set(true);
    this.error.set('');
    this.session
      .logout()
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        error: (error) => this.error.set(errorKey(error, 'sign_in_unavailable')),
      });
  }
}
