import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Session } from '../../core/auth/session';
import { ApiResponse, PageMeta } from '../../core/http/api-response';
import { Translate, errorKey } from '../../core/i18n/i18n';
import { MemberStatus, memberStatusLabel } from '../../shared/data/iam';

interface MembershipPeriod {
  periodId: string;
  organizationId: number;
  organizationName: string;
  department: string;
  position: string;
  status: MemberStatus;
  endReason: string | null;
  joinedAt: string;
  leftAt: string | null;
}

@Component({
  imports: [RouterLink, DatePipe, Translate],
  template: `
    <section class="panel personal-organizations">
      <header class="iam-heading">
        <div>
          <h1>{{ 'my_organizations' | t }}</h1>
          <p class="muted">{{ 'my_organizations_description' | t }}</p>
        </div>
        <div class="iam-actions">
          <a class="secondary" routerLink="/personal-profile">{{ 'profile' | t }}</a>
          <button class="text-button" type="button" (click)="signOut()">{{ 'sign_out' | t }}</button>
        </div>
      </header>
      @if (error()) { <p class="notice error" role="alert">{{ error() | t }}</p> }
      <div class="table-scroll" [attr.aria-busy]="busy()">
        <table>
          <thead><tr>
            <th scope="col">{{ 'membership_organization' | t }}</th>
            <th scope="col">{{ 'membership_position_department' | t }}</th>
            <th scope="col">{{ 'membership_period' | t }}</th>
            <th scope="col">{{ 'status' | t }}</th>
            <th scope="col">{{ 'membership_action' | t }}</th>
          </tr></thead>
          <tbody>
            @for (row of rows(); track row.periodId) {
              @let open = row.status === 'ACTIVE' && row.organizationId === session.account()?.organizationId;
              <tr [class.ended]="row.status === 'LOCKED' || row.status === 'INACTIVE'">
                <th scope="row">{{ row.organizationName }}</th>
                <td><strong>{{ row.position || '—' }}</strong><br>{{ row.department || '—' }}</td>
                <td>{{ 'membership_date_from' | t }} {{ row.joinedAt | date:'dd/MM/yyyy':'+0700' }} –
                  @if (row.leftAt) { {{ 'membership_date_to' | t }} {{ row.leftAt | date:'dd/MM/yyyy':'+0700' }} }
                  @else { {{ 'membership_present' | t }} }
                </td>
                <td>
                  <span class="entity-status" [attr.data-state]="row.status">{{ (row.status === 'ACTIVE' ? 'membership_joined' : labels(row.status)) | t }}</span>
                  @if (row.endReason) { <small class="end-reason">{{ row.endReason }}</small> }
                </td>
                <td>
                  @if (open) {
                    <a class="secondary" [routerLink]="session.home">{{ 'membership_open_workspace' | t }}</a>
                  } @else {
                    <span><i class="bi bi-lock" aria-hidden="true"></i>
                      {{ (row.leftAt ? 'membership_ended' : 'pending_assignment') | t }}
                    </span>
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="5">{{ (busy() ? 'loading' : 'membership_empty') | t }}</td></tr>
            }
          </tbody>
        </table>
      </div>
      @if (meta(); as result) {
        <nav class="iam-actions" [attr.aria-label]="'pagination' | t">
          <button class="secondary" type="button" [disabled]="busy() || result.page <= 1" (click)="load(result.page - 1)">{{ 'previous' | t }}</button>
          <span>{{ result.page }} / {{ result.totalPages || 1 }}</span>
          <button class="secondary" type="button" [disabled]="busy() || result.page >= result.totalPages" (click)="load(result.page + 1)">{{ 'next' | t }}</button>
        </nav>
      }
    </section>
  `,
  styles: [`
    :host { display: block; width: min(100%, 72rem); padding: clamp(.75rem, 3vw, 2rem); margin: auto; }
    .personal-organizations { display: grid; gap: 1rem; }
    .personal-organizations table { width: 100%; min-width: 43rem; }
    .personal-organizations tr.ended :is(td, th) { color: var(--ds-text-muted); background: color-mix(in srgb, var(--ds-text-muted) 8%, transparent); }
    .end-reason { display: block; margin-top: .35rem; overflow-wrap: anywhere; max-width: 24ch; }
  `],
})
export class MyOrganizations {
  readonly session = inject(Session);
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  readonly labels = memberStatusLabel;
  readonly rows = signal<MembershipPeriod[]>([]);
  readonly meta = signal<PageMeta | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');

  constructor() {
    this.load(1);
  }

  load(page: number) {
    this.busy.set(true);
    this.error.set('');
    this.http.get<ApiResponse<MembershipPeriod[]>>('/api/v1/auth/my-organizations', {
      params: { page, pageSize: 10 },
    }).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: ({ data, meta }) => {
        this.rows.set(data);
        this.meta.set(meta ?? null);
        this.busy.set(false);
      },
      error: error => {
        this.error.set(errorKey(error));
        this.busy.set(false);
      },
    });
  }

  signOut() {
    this.session.logout().subscribe({ error: error => this.error.set(errorKey(error)) });
  }
}
