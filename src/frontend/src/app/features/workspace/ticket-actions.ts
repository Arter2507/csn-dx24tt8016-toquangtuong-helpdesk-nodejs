import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { Session } from '../../core/auth/session';
import { I18n, Translate, errorKey } from '../../core/i18n/i18n';
import { WorkspaceService } from '../../shared/data/workspace.service';
import { Row, TechnicianOption, TicketDetails, Value } from '../../shared/data/workspace.types';
import { ticketPriorities } from '../../shared/data/workspace-labels';

export type TicketIntent = 'assign' | 'resolve' | 'reopen';

export function canEditTicket(ticket: Row & TicketDetails, session: Session) {
  return session.mode() === 'demo' && ticket['status'] !== 'CLOSED' && !ticket.mergedInto;
}

@Component({
  selector: 'app-ticket-actions',
  imports: [Translate, FormsModule],
  template: `
    @if (!intentOnly()) {
      <div class="iam-actions">
        @if (canTriage() && !assignOnly()) {
          <button class="secondary" type="button" (click)="openAssign()">
            {{ 'ticket_triage' | t }}
          </button>
        }
        @for (action of available(); track action.label) {
          <button
            class="secondary"
            type="button"
            [disabled]="busy()"
            (click)="selectAction(action)"
          >
            {{ action.label | t }}
          </button>
        }
      </div>
    }
    @if (panel() === 'assign') {
      <form class="iam-fields ticket-action-form" (ngSubmit)="assign()">
        @if (canAssign()) {
          <label class="field">
            {{ 'technician_2' | t }}
            <select
              name="assigneeId"
              [(ngModel)]="assigneeId"
              [disabled]="busy() || loadingOptions()"
            >
              <option [ngValue]="null" [disabled]="ticket()['status'] !== 'NEW'">
                {{ 'unassigned' | t }}
              </option>
              @for (person of technicians(); track person.id) {
                <option [ngValue]="person.id">
                  {{
                    'technician_workload'
                      | t
                        : {
                            name: person.fullName,
                            state: (person.online ? 'staff_online' : 'staff_offline') | t,
                            count: person.workload,
                          }
                  }}
                </option>
              }
            </select>
            @if (technicians()[0]; as recommended) {
              <span class="muted"
                >{{ 'ticket_suggestion_explanation' | t }}
                <button class="text-button" type="button" (click)="assigneeId = recommended.id">
                  {{ recommended.fullName }}
                </button>
              </span>
            }
          </label>
        }
        @if (canSetPriority() && !assignOnly()) {
          <label class="field">
            {{ 'priority' | t }}
            <select name="priority" [(ngModel)]="priority">
              @for (item of priorities; track item.value) {
                <option [value]="item.value">{{ item.label | t }}</option>
              }
            </select>
          </label>
        }
        <div class="iam-actions wide">
          <button
            class="primary"
            type="submit"
            [disabled]="
              busy() ||
              loadingOptions() ||
              !dirty() ||
              (canAssign() && assigneeId === null && ticket()['status'] !== 'NEW')
            "
          >
            {{ 'save_changes' | t }}
          </button>
          <button
            class="text-button"
            type="button"
            [disabled]="busy()"
            (click)="panel.set(null); discarded.emit()"
          >
            {{ 'cancel' | t }}
          </button>
        </div>
      </form>
    } @else if (!skipFeedback() && canGiveFeedback() && !feedbackDismissed()) {
      <form class="ticket-action-form field" (ngSubmit)="sendFeedback()">
        <strong>{{ 'binary_feedback' | t }}</strong>
        <div class="iam-actions">
          <button
            type="button"
            class="secondary"
            [attr.aria-pressed]="helpful === true"
            (click)="helpful = true"
          >
            <i class="bi bi-hand-thumbs-up"></i> {{ 'feedback_helpful' | t }}
          </button>
          <button
            type="button"
            class="secondary"
            [attr.aria-pressed]="helpful === false"
            (click)="helpful = false"
          >
            <i class="bi bi-hand-thumbs-down"></i> {{ 'feedback_unhelpful' | t }}
          </button>
        </div>
        <label class="field"
          >{{ 'feedback_comment' | t
          }}<textarea
            name="feedback"
            [(ngModel)]="feedbackNote"
            maxlength="500"
            rows="2"
          ></textarea>
        </label>
        <div class="iam-actions">
          <button type="submit" class="primary" [disabled]="busy() || helpful === null">
            {{ 'save_changes' | t }}
          </button>
          <button type="button" class="text-button" (click)="dismissFeedback()">
            {{ 'feedback_skip' | t }}
          </button>
        </div>
      </form>
    } @else if (panel() === 'note') {
      <form class="ticket-action-form field" (ngSubmit)="submitNote()">
        @if (resolving) {
          <div class="iam-fields">
            <label class="field">
              {{ 'ticket_resolution_action' | t }}
              <select name="resolutionCode" [(ngModel)]="resolutionCode" required>
                <option value="">{{ 'batch_choose' | t }}</option>
                @for (code of resolutionCodes; track code) {
                  <option [value]="code">{{ 'ticket_resolution_' + code | t }}</option>
                }
              </select>
            </label>
            <label class="field">
              {{ 'ticket_cause' | t }}
              <select name="causeCode" [(ngModel)]="causeCode" [required]="detailsRequired">
                <option value="">{{ (detailsRequired ? 'batch_choose' : 'optional') | t }}</option>
                @for (code of causeCodes; track code) {
                  <option [value]="code">{{ 'ticket_cause_' + code | t }}</option>
                }
              </select>
            </label>
          </div>
          <label class="field"
            >{{ 'sla_first_contact_field' | t }}
            <select name="firstContact" [(ngModel)]="firstContact">
              <option value="">{{ 'optional' | t }}</option>
              <option value="YES">{{ 'sla_first_contact_yes' | t }}</option>
              <option value="NO">{{ 'sla_first_contact_no' | t }}</option>
            </select>
          </label>
          @if (detailsRequired) {
            <label class="field">
              {{ 'ticket_root_cause_details' | t }}
              <textarea
                name="cause"
                [(ngModel)]="cause"
                maxlength="800"
                rows="2"
                required
              ></textarea>
            </label>
          }
          <label class="field">
            {{ 'ticket_resolution_macros' | t }}
            <select name="macro" [ngModel]="macro" (ngModelChange)="applyMacro($event)">
              <option value="">{{ 'batch_choose' | t }}</option>
              @for (code of macroCodes; track code) {
                <option [value]="code">{{ 'ticket_resolution_' + code | t }}</option>
              }
            </select>
          </label>
        }
        <label for="ticket-action-note">{{
          (selected?.target === 'RESOLVED'
            ? 'ticket_solution'
            : selected?.target === 'IN_PROGRESS'
              ? 'ticket_reopen_reason'
              : 'request_more_information'
          ) | t
        }}</label>
        <textarea
          id="ticket-action-note"
          name="note"
          [(ngModel)]="note"
          maxlength="2000"
          [required]="!resolving || detailsRequired"
        ></textarea>
        <div class="iam-actions">
          <button class="primary" type="submit" [disabled]="busy() || !canSubmitNote">
            {{ selected?.label | t }}
          </button>
          <button
            class="text-button"
            type="button"
            [disabled]="busy()"
            (click)="panel.set(null); discarded.emit()"
          >
            {{ 'cancel' | t }}
          </button>
        </div>
      </form>
    }
    @if (error()) {
      <p class="notice error" role="alert">{{ error() | t }}</p>
    }
  `,
})
export class TicketActions implements OnInit {
  readonly ticket = input.required<Row & TicketDetails>();
  readonly changed = output<Row & TicketDetails>();
  private readonly session = inject(Session);
  private readonly i18n = inject(I18n);
  private readonly service = inject(WorkspaceService);
  readonly busy = signal(false);
  readonly loadingOptions = signal(false);
  readonly error = signal('');
  readonly panel = signal<'assign' | 'note' | null>(null);
  private openedVersion = 0;
  readonly technicians = signal<TechnicianOption[]>([]);
  private readonly dismissedFor = signal<number | null>(null);
  readonly feedbackDismissed = computed(() => this.dismissedFor() === this.ticket().id);

  dismissFeedback() {
    this.dismissedFor.set(this.ticket().id);
  }
  readonly canGiveFeedback = computed(
    () =>
      this.session.can('ticket:close') &&
      this.ticket()['status'] === 'CLOSED' &&
      this.ticket()['requesterId'] === this.session.account()?.id &&
      !this.ticket().feedbackSubmitted,
  );
  assigneeId: number | null = null;
  note = '';
  helpful: boolean | null = null;
  feedbackNote = '';
  cause = '';
  causeCode = '';
  resolutionCode = '';
  firstContact = '';
  macro = '';
  readonly causeCodes = [
    'USER_ACTION',
    'HARDWARE',
    'NETWORK',
    'SOFTWARE',
    'CONFIGURATION',
    'OTHER',
  ];
  readonly resolutionCodes = [
    'GUIDED',
    'RESTARTED',
    'PERMISSION_GRANTED',
    'REPLACED',
    'PATCHED',
    'CONFIGURED',
    'OTHER',
  ];
  readonly macroCodes = [
    'GUIDED',
    'RESTARTED',
    'PERMISSION_GRANTED',
    'REPLACED',
    'PATCHED',
    'CONFIGURED',
  ];
  priority = '';
  readonly priorities = ticketPriorities;
  selected: { target: string; label: string } | null = null;
  readonly canAssign = computed(() => this.session.can('ticket:assign'));
  readonly canSetPriority = computed(() => this.session.can('ticket:priority'));
  readonly canTriage = computed(
    () =>
      !this.requesterOnly() &&
      (this.canAssign() || this.canSetPriority()) &&
      !this.ticket().mergedInto &&
      !['RESOLVED', 'CLOSED'].includes(String(this.ticket()['status'])),
  );
  readonly requesterOnly = input(false);
  readonly skipFeedback = input(false);
  readonly assignOnly = input(false);
  readonly intent = input<TicketIntent | null>(null);
  readonly intentOnly = input(false);
  readonly discarded = output<void>();

  ngOnInit() {
    const intent = this.intent();
    if (!intent) return;
    if (
      intent === 'assign' &&
      this.canAssign() &&
      this.canTriage() &&
      this.ticket()['status'] === 'NEW'
    ) {
      this.openAssign();
      return;
    }
    const action = this.available().find(({ label }) => label === 'ticket_' + intent);
    if (action) this.selectAction(action);
    else this.error.set('desk_move_unavailable');
  }

  dirty() {
    return (
      (this.panel() === 'assign' &&
        (this.assigneeId !== this.ticket()['assigneeId'] ||
          this.priority !== this.ticket()['priority'])) ||
      (this.panel() === 'note' &&
        !!(
          this.note.trim() ||
          this.cause.trim() ||
          this.causeCode ||
          this.resolutionCode ||
          this.firstContact
        )) ||
      (this.canGiveFeedback() &&
        !this.feedbackDismissed() &&
        (this.helpful !== null || !!this.feedbackNote.trim()))
    );
  }

  readonly available = computed(() => {
    const ticket = this.ticket();
    const account = this.session.account();
    if (this.assignOnly() || ticket.mergedInto || !account) return [];
    const canHandle =
      !this.requesterOnly() &&
      this.session.can('ticket:edit') &&
      this.session.hasRole('TECHNICIAN') &&
      account.id === ticket['assigneeId'] &&
      ticket.canProcess !== false;
    switch (ticket['status']) {
      case 'NEW':
        return canHandle && ticket['assigneeId']
          ? [{ target: 'IN_PROGRESS', label: 'ticket_start' }]
          : [];
      case 'IN_PROGRESS':
        return canHandle
          ? [
              { target: 'RESOLVED', label: 'ticket_resolve' },
              { target: 'PENDING_CUSTOMER', label: 'request_more_information' },
            ]
          : [];
      case 'PENDING_CUSTOMER':
        return canHandle ? [{ target: 'IN_PROGRESS', label: 'ticket_resume' }] : [];
      case 'RESOLVED':
        return this.session.can('ticket:close') && account.id === ticket['requesterId']
          ? [
              { target: 'CLOSED', label: 'ticket_close' },
              { target: 'IN_PROGRESS', label: 'ticket_reopen' },
            ]
          : [];
      default:
        return [];
    }
  });

  openAssign() {
    this.error.set('');
    this.openedVersion = Number(this.ticket()['version']);
    this.panel.set('assign');
    this.priority = String(this.ticket()['priority']);
    const current = this.ticket()['assigneeId'];
    this.assigneeId = typeof current === 'number' ? current : null;
    if (!this.canAssign()) return;
    this.technicians.set([]);
    this.loadingOptions.set(true);
    this.service
      .assignableTechnicians(Number(this.ticket()['categoryId']), this.ticket().id)
      .pipe(finalize(() => this.loadingOptions.set(false)))
      .subscribe({
        next: ({ data }) => this.technicians.set(data),
        error: (error) => this.error.set(errorKey(error)),
      });
  }

  selectAction(action: { target: string; label: string }) {
    this.error.set('');
    if (
      action.target === 'RESOLVED' ||
      action.target === 'PENDING_CUSTOMER' ||
      action.label === 'ticket_reopen'
    ) {
      this.openedVersion = Number(this.ticket()['version']);
      this.selected = action;
      this.note = '';
      this.cause = '';
      this.causeCode = '';
      this.resolutionCode = '';
      this.firstContact = '';
      this.macro = '';
      this.panel.set('note');
    } else this.save('transitions', { toStatus: action.target });
  }

  sendFeedback() {
    if (this.helpful === null || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.service
      .feedback(this.ticket().id, this.helpful, this.feedbackNote.trim())
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => {
          this.dismissFeedback();
          this.changed.emit(Object.assign({}, this.ticket(), { feedbackSubmitted: true }));
        },
        error: (error) => this.error.set(errorKey(error)),
      });
  }

  submitNote() {
    if (!this.selected || !this.canSubmitNote) return;
    const toStatus = this.selected.target;
    this.save('transitions', {
      toStatus,
      ...(this.note.trim() ? { note: this.note.trim() } : {}),
      ...(this.resolving
        ? {
            resolutionCode: this.resolutionCode,
            ...(this.firstContact ? { firstContact: this.firstContact === 'YES' } : {}),
            ...(this.causeCode ? { causeCode: this.causeCode } : {}),
            ...(this.cause.trim() ? { cause: this.cause.trim() } : {}),
          }
        : {}),
    });
  }

  get resolving() {
    return this.selected?.target === 'RESOLVED';
  }

  get detailsRequired() {
    return ['HIGH', 'URGENT'].includes(String(this.ticket()['priority']));
  }

  get canSubmitNote() {
    return this.resolving
      ? !!this.resolutionCode &&
          (!this.detailsRequired || !!(this.causeCode && this.cause.trim() && this.note.trim()))
      : !!this.note.trim();
  }

  applyMacro(code: string) {
    this.macro = code;
    if (!code) return;
    this.resolutionCode = code;
    this.note = this.i18n.text('ticket_macro_' + code);
  }

  assign() {
    if (this.canAssign() && this.canSetPriority() && !this.assignOnly())
      this.save('triage', { assigneeId: this.assigneeId, priority: this.priority });
    else if (this.canAssign()) this.save('assignee', { assigneeId: this.assigneeId });
    else if (this.canSetPriority()) this.save('priority', { priority: this.priority });
  }

  save(action: 'transitions' | 'triage' | 'assignee' | 'priority', data: Record<string, Value>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.service
      .ticketAction(
        this.ticket().id,
        this.panel() ? this.openedVersion : Number(this.ticket()['version']),
        action,
        data,
      )
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: ({ data }) => {
          this.panel.set(null);
          this.changed.emit(data);
        },
        error: (error) => this.error.set(errorKey(error)),
      });
  }
}
