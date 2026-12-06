import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { httpResource, HttpContext } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { auditTime, finalize, merge, timer } from 'rxjs';
import { Session } from '../../core/auth/session';
import { Translate, errorKey } from '../../core/i18n/i18n';
import { silentRequest } from '../../core/http/network-progress';
import { WorkspaceService } from '../../shared/data/workspace.service';
import { Row, TicketComment, TicketDetails } from '../../shared/data/workspace.types';
import { ApiResponse } from '../../core/http/api-response';
import { canTeamChat } from '../notifications/team-chat-access';
import { Notifications } from '../notifications/notifications';

@Component({
  selector: 'app-drawer-conversation',
  imports: [DatePipe, FormsModule, Translate],
  styles: [
    `
      .conversation-tabs,
      .proof-gallery {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
      }
      .internal-composer {
        background: #fffbeb;
        color: #422e08;
        border: 1px solid #f59e0b;
        padding: 0.75rem;
        border-radius: 0.75rem;
      }
      .internal-composer textarea {
        background: var(--surface, white);
        color: var(--text, #172437);
      }
      .proof-image {
        display: block;
        max-width: min(11rem, 100%);
        max-height: 8rem;
        border-radius: 0.5rem;
        object-fit: contain;
      }
      .drawer-event-note {
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }
    `,
  ],
  template: `
    <section
      class="drawer-section desk-conversation"
      aria-label="{{ 'desk_ticket_conversation' | t }}"
    >
      <h3>{{ 'desk_ticket_conversation' | t }}</h3>
      @if (thread.error(); as failure) {
        <p class="notice error" role="alert">{{ formatError(failure) | t }}</p>
        <button type="button" class="text-button" (click)="thread.reload()">
          {{ 'try_again' | t }}
        </button>
      } @else if (thread.hasValue()) {
        <ol class="drawer-timeline" tabindex="0" [attr.aria-label]="'desk_ticket_conversation' | t">
          @for (message of thread.value().data; track message.id) {
            <li>
              <div class="drawer-event">
                <div>
                  <strong>{{ message.authorName }}</strong>
                  @if (message.kind === 'WORKLOG' || message.kind === 'RESOLUTION') {
                    <span class="badge">{{
                      (message.kind === 'WORKLOG' ? 'ticket_worklog' : 'ticket_resolution_report')
                        | t
                    }}</span>
                  }
                  @if (message.internal) {
                    <span class="badge">{{ 'internal_note' | t }}</span>
                  }
                </div>
                <time [attr.datetime]="message.createdAt">{{
                  message.createdAt | date: 'dd/MM HH:mm' : '+0700'
                }}</time>
              </div>
              <p class="drawer-event-note">{{ message.body }}</p>
              <div class="proof-gallery">
                @for (file of message.attachments ?? []; track file.id) {
                  <a [href]="'/api/v1/tickets/' + ticket().id + '/attachments/' + file.id">
                    @if (file.type.startsWith('image/')) {
                      <img
                        class="proof-image"
                        [alt]="file.name"
                        loading="lazy"
                        [src]="
                          '/api/v1/tickets/' +
                          ticket().id +
                          '/attachments/' +
                          file.id +
                          '?preview=1'
                        "
                      />
                    }
                    {{ file.name }}
                  </a>
                }
              </div>
            </li>
          } @empty {
            <li class="muted">{{ 'no_comments' | t }}</li>
          }
        </ol>
      } @else {
        <p class="muted" role="status">{{ 'loading' | t }}</p>
      }
      @if (expired()) {
        <p class="muted">{{ 'api_CHAT_EXPIRED' | t }}</p>
      } @else if (canWrite()) {
        @if (isStaff()) {
          <div class="conversation-tabs" [attr.aria-label]="'desk_ticket_conversation' | t">
            @for (option of modes(); track option.value) {
              <button
                type="button"
                class="secondary"
                [attr.aria-pressed]="mode() === option.value"
                [disabled]="saving()"
                (click)="mode.set(option.value)"
              >
                {{ option.label | t }}
              </button>
            }
          </div>
        }
        <form class="field" [class.internal-composer]="mode() === 'internal'" (ngSubmit)="send()">
          <label class="field"
            >{{ (mode() === 'worklog' ? 'ticket_worklog' : 'desk_message') | t }}
            <textarea
              name="desk-message"
              rows="3"
              maxlength="5000"
              required
              [(ngModel)]="body"
              [disabled]="saving()"
            ></textarea>
          </label>
          @if (mode() === 'internal') {
            <small>{{ 'team_mention_hint' | t }}</small>
            @if (mentionOptions().length) {
              <div class="conversation-tabs">
                @for (person of mentionOptions(); track person.id) {
                  <button type="button" class="secondary" (click)="mention(person)">
                    @{{ person.name }}
                  </button>
                }
              </div>
            }
          }
          @if (mode() === 'worklog') {
            <label class="field">
              {{ 'ticket_proof_files' | t }}
              <input
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.txt,.log"
                (change)="files = Array.from($any($event.target).files)"
              />
            </label>
          }
          <button type="submit" class="primary" [disabled]="saving() || !body.trim()">
            {{ 'send_comment' | t }}
          </button>
        </form>
      }
      @if (error()) {
        <p class="notice error" role="alert">{{ error() | t }}</p>
      }
    </section>
  `,
})
export class DrawerConversation {
  readonly ticket = input.required<Row & TicketDetails>();
  readonly sent = output<void>();
  private readonly service = inject(WorkspaceService);
  private readonly session = inject(Session);
  readonly formatError = errorKey;
  readonly saving = signal(false);
  readonly error = signal('');
  private readonly now = signal(Date.now());
  readonly thread = httpResource<{ data: TicketComment[]; meta: { chatExpiresAt: string | null } }>(
    () => ({
      url: '/api/v1/tickets/' + this.ticket().id + '/comments',
      context: new HttpContext().set(silentRequest, true),
    }),
  );
  readonly expired = computed(() => {
    const expiry = this.thread.hasValue()
      ? this.thread.value().meta.chatExpiresAt
      : this.ticket()['chatExpiresAt'];
    return Boolean(
      this.ticket().mergedInto || (expiry && Date.parse(String(expiry)) <= this.now()),
    );
  });
  readonly isHandler = computed(
    () =>
      canTeamChat(this.session) &&
      this.session.can('ticket:edit') &&
      this.ticket()['assigneeId'] === this.session.account()?.id &&
      this.ticket().canProcess === true,
  );
  readonly isStaff = computed(
    () =>
      this.isHandler() ||
      (canTeamChat(this.session) &&
        (this.session.hasRole('ADMIN') ||
          this.session.hasRole('DISPATCHER') ||
          (!!this.session.account()?.dataScope &&
            this.session.can('ticket:assign', 'ticket:priority')))),
  );
  readonly modes = computed(() => [
    { value: 'public' as const, label: 'team_public_reply' },
    { value: 'internal' as const, label: 'internal_note' },
    ...(this.isHandler() && this.ticket()['status'] === 'IN_PROGRESS'
      ? [{ value: 'worklog' as const, label: 'ticket_worklog' }]
      : []),
  ]);
  readonly directory = httpResource<ApiResponse<{ id: number; name: string }[]>>(() =>
    this.isStaff() && this.mode() === 'internal'
      ? '/api/v1/tickets/' + this.ticket().id + '/mentions'
      : undefined,
  );
  readonly canWrite = computed(
    () =>
      this.session.can('ticket:comment') &&
      (this.isStaff() ||
        (this.ticket()['requesterId'] === this.session.account()?.id &&
          this.ticket()['status'] !== 'PENDING_CUSTOMER')),
  );
  private drafts = { public: '', internal: '', worklog: '' };
  get body() {
    return this.drafts[this.mode()];
  }
  set body(value: string) {
    this.drafts[this.mode()] = value;
  }
  readonly mode = signal<'public' | 'internal' | 'worklog'>('public');
  readonly Array = Array;
  files: File[] = [];
  private mentions = new Map<number, string>();

  mentionOptions() {
    const fragment = this.body
      .match(/(?:^|\s)@([^@\n]*)$/)?.[1]
      ?.trim()
      .toLocaleLowerCase();
    if (fragment == null || !this.directory.hasValue()) return [];
    return this.directory
      .value()
      .data.filter(
        (person) =>
          !this.mentions.has(person.id) && person.name.toLocaleLowerCase().includes(fragment),
      )
      .slice(0, 5);
  }
  mention(person: { id: number; name: string }) {
    this.body = this.body.replace(/@[^@\n]*$/, '@' + person.name + ' ');
    this.mentions.set(person.id, person.name);
  }

  constructor() {
    merge(inject(Notifications).ticketChanges, timer(30000, 30000))
      .pipe(auditTime(200), takeUntilDestroyed())
      .subscribe(() => {
        this.now.set(Date.now());
        if (!this.saving()) this.thread.reload();
      });
  }

  dirty() {
    return Object.values(this.drafts).some((text) => text.trim()) || this.files.length > 0;
  }

  send() {
    const body = this.body.trim();
    if (!body || !this.canWrite() || this.expired() || this.saving()) return;
    const mode = this.mode();
    if (!this.modes().some((option) => option.value === mode)) return;
    this.saving.set(true);
    this.error.set('');
    this.service
      .addComment(this.ticket().id, body, mode === 'internal', {
        ...(mode === 'worklog' ? { kind: 'WORKLOG', files: this.files } : {}),
        ...(mode === 'internal'
          ? {
              mentions: [...this.mentions]
                .filter(([, name]) => body.includes('@' + name))
                .map(([id]) => id),
            }
          : {}),
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.drafts[mode] = '';
          if (mode === 'worklog') this.files = [];
          if (mode === 'internal') this.mentions.clear();
          if (this.mode() === mode) this.mode.set('public');
          this.thread.reload();
          this.sent.emit();
        },
        error: (error) => this.error.set(errorKey(error)),
      });
  }
}
