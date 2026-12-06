import { Component, input, model } from '@angular/core';
import { Translate } from '../../core/i18n/i18n';

@Component({
  selector: 'app-password-field',
  exportAs: 'passwordField',
  imports: [Translate],
  template: `
    <ng-content />
    <button
      type="button"
      class="password-eye"
      [attr.aria-label]="(visible() ? 'hide_password' : 'show_password') | t: { field: (label() | t) }"
      [attr.aria-pressed]="visible()"
      (click)="visible.set(!visible())"
    >
      <i class="bi" [class]="visible() ? 'bi-eye-slash' : 'bi-eye'" aria-hidden="true"></i>
    </button>
  `,
})
export class PasswordField {
  readonly label = input('password');
  readonly visible = model(false);
}
