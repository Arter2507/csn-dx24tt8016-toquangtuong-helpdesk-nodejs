import { Component, inject } from '@angular/core';
import { Session } from '../../core/auth/session';
import { Translate } from '../../core/i18n/i18n';
import { EmployeeNumbering } from '../settings/employee-numbering';
import { TicketNumberSettings } from '../settings/ticket-number-settings';

@Component({
  imports: [Translate, EmployeeNumbering, TicketNumberSettings],
  template: `
    <header class="page-heading">
      <div>
        <h1>{{ 'numbering_settings' | t }}</h1>
      </div>
    </header>
    <div class="numbering-settings">
      @if (session.hasRole('ADMIN') && session.can('settings:numbering')) {
        <app-ticket-number-settings />
      }
      @if (session.mode() === 'mysql' && session.can('settings:numbering')) {
        <app-employee-numbering />
      }
    </div>
  `,
})
export class DirectoryNumbering {
  readonly session = inject(Session);
}
