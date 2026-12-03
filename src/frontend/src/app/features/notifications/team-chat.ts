import { DatePipe } from '@angular/common';
import { HttpClient, HttpContext, httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { auditTime, finalize, merge, timer } from 'rxjs';
import { Session } from '../../core/auth/session';
import { ApiResponse } from '../../core/http/api-response';
import { silentRequest } from '../../core/http/network-progress';
import { errorKey, Translate } from '../../core/i18n/i18n';
import { BaseDrawer } from '../../shared/ui/base-drawer';
import { Notifications } from './notifications';

interface Contact {
  id: number;
  name: string;
}
interface Message {
  id: number;
  body: string;
  senderName: string;
  senderId: number;
  createdAt: string;
}
type Channel = Contact & { kind: 'direct' | 'unit' };
export interface TeamDirectory {
  people: Contact[];
  units: Contact[];
}
export const teamChatUrl = '/api/v1/team-chat';

export function canTeamChat(session: Session) {
  return (
    session.mode() === 'mysql' &&
    !!session.account()?.organizationId &&
    session.can('ticket:view') &&
    (['ADMIN', 'DISPATCHER', 'TECHNICIAN'].some((role) => session.hasRole(role)) ||
      (!!session.account()?.dataScope &&
        session.can('ticket:edit', 'ticket:claim', 'ticket:route')))
  );
}

@Component({
  selector: 'app-team-chat',
  imports: [DatePipe, FormsModule, Translate, BaseDrawer],
  styles: [
    `
      :host {
        display: contents;
      }
      .team-channel-list {
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem;
        margin-block: 0.4rem 0.9rem;
      }
      .team-message {
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }
      .team-thread {
        max-height: 55vh;
        overflow: auto;
        padding-inline: 1rem;
      }
    `,
  ],
  template: `
    @if (allowed()) {
      <button
        type="button"
        class="icon-button"
        [title]="'team_chat' | t"
        [attr.aria-label]="'team_chat' | t"
        (click)="opened.set(true); drawer.showModal()"
      >
        <i class="bi bi-chat-left-text" aria-hidden="true"></i>
      </button>
      <dialog
        appBaseDrawer
        #drawer
        #base="baseDrawer"
        [attr.aria-label]="'team_chat' | t"
        [dirty]="dirty"
        (close)="reset()"
      >
        <header class="drawer-header">
          <h2>{{ 'team_chat' | t }}</h2>
          <button
            type="button"
            class="icon-button"
            [attr.aria-label]="'close' | t"
            (click)="base.close()"
          >
            <i class="bi bi-x-lg" aria-hidden="true"></i>
          </button>
        </header>
        <div class="drawer-body">
          @if (directory.hasValue()) {
            <strong>{{ 'team_direct' | t }}</strong>
            <div class="team-channel-list">
              @for (person of directory.value().data.people; track person.id) {
                <button
                  type="button"
                  [class.primary]="selected()?.kind === 'direct' && selected()?.id === person.id"
                  [class.secondary]="selected()?.kind !== 'direct' || selected()?.id !== person.id"
                  (click)="choose(person, 'direct')"
                >
                  {{ person.name }}
                </button>
              }
            </div>
            <strong>{{ 'team_units' | t }}</strong>
            <div class="team-channel-list">
              @for (unit of directory.value().data.units; track unit.id) {
                <button
                  type="button"
                  [class.primary]="selected()?.kind === 'unit' && selected()?.id === unit.id"
                  [class.secondary]="selected()?.kind !== 'unit' || selected()?.id !== unit.id"
                  (click)="choose(unit, 'unit')"
                >
                  {{ unit.name }}
                </button>
              }
            </div>
          } @else if (directory.error()) {
            <p class="notice error">{{ 'we_couldnt_load_your_data' | t }}</p>
          } @else {
            <p role="status">{{ 'loading' | t }}</p>
          }
          @if (selected(); as channel) {
            <h3>{{ channel.name }}</h3>
            @if (thread.hasValue()) {
              <ul class="drawer-timeline team-thread" tabindex="0">
                @for (message of thread.value().data; track message.id) {
                  <li>
                    <div class="drawer-event">
                      <strong>{{ message.senderName }}</strong>
                      <time>{{ message.createdAt | date: 'dd/MM HH:mm' : '+0700' }}</time>
                    </div>
                    <p class="team-message">{{ message.body }}</p>
                  </li>
                } @empty {
                  <li>{{ 'no_comments' | t }}</li>
                }
              </ul>
            } @else if (thread.error()) {
              <p class="notice error">{{ formatError(thread.error()) | t }}</p>
            } @else {
              <p role="status">{{ 'loading' | t }}</p>
            }
            <form class="field" data-drawer-save (ngSubmit)="send()">
              <label class="field"
                >{{ 'desk_message' | t }}
                <textarea name="message" [(ngModel)]="body" rows="3" maxlength="2000"></textarea>
              </label>
              <button type="submit" class="primary" [disabled]="saving() || !body.trim()">
                {{ 'send_comment' | t }}
              </button>
            </form>
            @if (error()) {
              <p role="alert" class="notice error">{{ error() | t }}</p>
            }
          }
        </div>
      </dialog>
    }
  `,
})
export class TeamChat {
  private readonly session = inject(Session);
  private readonly http = inject(HttpClient);
  readonly allowed = computed(() => canTeamChat(this.session));
  readonly opened = signal(false);
  readonly selected = signal<Channel | null>(null);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly formatError = errorKey;
  private readonly drafts = new Map<string, string>();
  private readonly url = computed(() => {
    const channel = this.selected();
    return channel && this.allowed()
      ? teamChatUrl + '/' + channel.kind + '/' + channel.id
      : undefined;
  });
  readonly directory = httpResource<ApiResponse<TeamDirectory>>(() =>
    this.opened() && this.allowed() ? teamChatUrl + '/directory' : undefined,
  );
  readonly thread = httpResource<ApiResponse<Message[]>>(() => {
    const url = this.url();
    return url ? { url, context: new HttpContext().set(silentRequest, true) } : undefined;
  });
  get body() {
    return this.drafts.get(this.url() ?? '') ?? '';
  }
  set body(value: string) {
    this.drafts.set(this.url() ?? '', value);
  }
  readonly dirty = () => [...this.drafts.values()].some((value) => value.trim());

  constructor() {
    merge(inject(Notifications).teamChanges, timer(30000, 30000))
      .pipe(auditTime(120), takeUntilDestroyed())
      .subscribe(() => {
        if (this.opened()) this.thread.reload();
      });
  }
  choose(contact: Contact, kind: Channel['kind']) {
    this.selected.set({ ...contact, kind });
    this.error.set('');
  }
  reset() {
    this.opened.set(false);
    this.selected.set(null);
    this.drafts.clear();
    this.error.set('');
  }
  send() {
    const url = this.url();
    const body = this.body.trim();
    if (!url || !body || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.http
      .post(url, { body })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.drafts.delete(url);
          if (this.url() === url) this.thread.reload();
        },
        error: (error) => {
          if (this.url() === url) this.error.set(errorKey(error));
        },
      });
  }
}
