import { CustomSelect } from '../../shared/ui/custom-select';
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
  imports: [CustomSelect, Translate, FormsModule],
  template: `
    @if (!intentOnly()) {
      <div class="iam-actions">
        @if (canTriage() && canAssign() && !assignOnly()) {
          <button class="secondary" type="button" (click)="openAssign()">
            {{ 'ticket_route' | t }}
          </button>
        }
        @if (canTriage() && canSetPriority() && !assignOnly()) {
          <button class="secondary" type="button" (click)="openPriority()">
            {{ 'priority' | t }}
          </button>
        }
        @if (canClaim() && !assignOnly()) {
          <button class="primary" type="button" [disabled]="busy()" (click)="save('claim', {})">
            <i class="bi bi-hand-index-thumb" aria-hidden="true"></i> {{ 'ticket_claim' | t }}
          </button>
        }
        @if (canTransfer() && !assignOnly()) {
          <button class="secondary" type="button" [disabled]="busy()" (click)="openAssign(true)">
            {{ 'ticket_reroute' | t }}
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
    @if (panel() === 'assign' || panel() === 'transfer' || panel() === 'priority') {
      <form class="iam-fields ticket-action-form" (ngSubmit)="assign()">
        @if (panel() === 'priority') {
          <label class="field">
            {{ 'priority' | t }}
            <select appCustomSelect name="priority" [(ngModel)]="priority">
              @for (item of priorities; track item.value) {
                <option [value]="item.value">{{ item.label | t }}</option>
              }
            </select>
          </label>
        } @else {
          <label class="field">
            {{ 'ticket_handling_unit' | t }}
            <select
              appCustomSelect
              data-searchable
              name="routingUnit"
              [ngModel]="unitId"
              (ngModelChange)="setUnit($event)"
              [disabled]="busy() || loadingOptions()"
            >
              <option [ngValue]="null">{{ 'ticket_return_to_dispatch' | t }}</option>
              @for (unit of units(); track unit.id) {
                <option [ngValue]="unit.id">{{ unit.name }}</option>
              }
            </select>
          </label>
          @if (panel() === 'assign') {
            <label class="field">
              {{ 'technician_2' | t }}
              <select
                appCustomSelect
                data-searchable
                name="assigneeId"
                [(ngModel)]="assigneeId"
                [disabled]="busy() || loadingOptions()"
              >
                <option [ngValue]="null">{{ 'unassigned' | t }}</option>
                @for (person of unitTechnicians; track person.id) {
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
            </label>
          } @else {
            <label class="field">
              {{ 'ticket_transfer_reason' | t }}
              <textarea
                name="transferNote"
                [(ngModel)]="note"
                rows="2"
                maxlength="2000"
                required
              ></textarea>
            </label>
          }
        }
        <div class="iam-actions wide">
          <button
            class="primary"
            type="submit"
            [disabled]="
              busy() ||
              loadingOptions() ||
              (!!error() && panel() !== 'priority' && !units().length && !technicians().length) ||
              (panel() === 'transfer' ? !note.trim() : !dirty())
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
        <strong>{{ 'ticket_satisfaction_rating' | t }}</strong>
        <div class="iam-actions" role="group" [attr.aria-label]="'ticket_satisfaction_rating' | t">
          @for (score of scores; track score) {
            <button
              type="button"
              class="secondary"
              [attr.aria-pressed]="rating === score"
              (click)="rating = score"
              [class.primary]="rating === score"
            >
              {{ score }} <i class="bi bi-star-fill" aria-hidden="true"></i>
            </button>
          }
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
          <button type="submit" class="primary" [disabled]="busy() || rating === null">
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
              <select appCustomSelect name="resolutionCode" [(ngModel)]="resolutionCode" required>
                <option value="">{{ 'batch_choose' | t }}</option>
                @for (code of resolutionCodes; track code) {
                  <option [value]="code">{{ 'ticket_resolution_' + code | t }}</option>
                }
              </select>
            </label>
            <label class="field">
              {{ 'ticket_cause' | t }}
              <select appCustomSelect name="causeCode" [(ngModel)]="causeCode">
                <option value="">{{ 'batch_choose' | t }}</option>
                @for (code of causeCodes; track code) {
                  <option [value]="code">{{ 'ticket_cause_' + code | t }}</option>
                }
              </select>
            </label>
          </div>
          <label class="field"
            >{{ 'sla_first_contact_field' | t }}
            <select appCustomSelect name="firstContact" [(ngModel)]="firstContact">
              <option value="">{{ 'optional' | t }}</option>
              <option value="YES">{{ 'sla_first_contact_yes' | t }}</option>
              <option value="NO">{{ 'sla_first_contact_no' | t }}</option>
            </select>
          </label>
          @if (resolving) {
            <label class="field">
              {{ 'ticket_root_cause_details' | t }}
              <textarea
                name="cause"
                [(ngModel)]="cause"
                maxlength="800"
                rows="2"
                [required]="!causeCode"
              ></textarea>
            </label>
          }
          <label class="field">
            {{ 'ticket_resolution_macros' | t }}
            <select
              appCustomSelect
              name="macro"
              [ngModel]="macro"
              (ngModelChange)="applyMacro($event)"
            >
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
          required
          [attr.minlength]="resolving ? 20 : null"
        ></textarea>
        @if (resolving) {
          <label class="field">
            {{
              (ticket().requireResolutionImage
                ? 'ticket_proof_photo_required'
                : 'ticket_proof_files'
              ) | t
            }}
            <input
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.txt,.log"
              (change)="proofFiles = Array.from($any($event.target).files)"
            />
          </label>
        }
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
  readonly panel = signal<'assign' | 'transfer' | 'priority' | 'note' | null>(null);
  readonly Array = Array;
  proofFiles: File[] = [];
  private openedVersion = 0;
  readonly technicians = signal<TechnicianOption[]>([]);
  readonly units = signal<{ id: number; name: string }[]>([]);
  unitId: number | null = null;
  get unitTechnicians() {
    return this.technicians().filter((person) => !this.unitId || person.unitId === this.unitId);
  }
  setUnit(id: number | null) {
    this.unitId = id;
    if (!this.unitTechnicians.some((person) => person.id === this.assigneeId))
      this.assigneeId = null;
  }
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
  readonly scores = [1, 2, 3, 4, 5] as const;
  rating: number | null = null;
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
  readonly canClaim = computed(
    () => !this.requesterOnly() && this.session.can('ticket:claim') && this.ticket().canClaim,
  );
  readonly canTransfer = computed(
    () =>
      !this.requesterOnly() &&
      this.session.can('ticket:route') &&
      this.ticket()['assigneeId'] === this.session.account()?.id &&
      ['NEW', 'IN_PROGRESS', 'PENDING_CUSTOMER'].includes(String(this.ticket()['status'])),
  );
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
    if (intent === 'assign' && this.canAssign() && this.canTriage()) {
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
          this.unitId !== (this.ticket().handlingUnitId ?? null))) ||
      (this.panel() === 'priority' && this.priority !== this.ticket()['priority']) ||
      (this.panel() === 'transfer' && !!this.note.trim()) ||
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
        (this.rating !== null || !!this.feedbackNote.trim()))
    );
  }

  readonly available = computed(() => {
    const ticket = this.ticket();
    const account = this.session.account();
    if (this.assignOnly() || ticket.mergedInto || !account) return [];
    const canHandle =
      !this.requesterOnly() &&
      this.session.can('ticket:edit') &&
      (this.session.hasRole('TECHNICIAN') || !!account.dataScope) &&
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

  openPriority() {
    this.error.set('');
    this.openedVersion = Number(this.ticket()['version']);
    this.priority = String(this.ticket()['priority']);
    this.panel.set('priority');
  }

  openAssign(transfer = false) {
    this.error.set('');
    this.openedVersion = Number(this.ticket()['version']);
    this.panel.set(transfer ? 'transfer' : 'assign');
    this.unitId = transfer ? null : (this.ticket().handlingUnitId ?? null);
    this.note = '';
    const current = this.ticket()['assigneeId'];
    this.assigneeId = typeof current === 'number' ? current : null;
    this.units.set([]);
    this.technicians.set([]);
    this.loadingOptions.set(true);
    this.service
      .routingOptions(Number(this.ticket()['categoryId']), this.ticket().id)
      .pipe(finalize(() => this.loadingOptions.set(false)))
      .subscribe({
        next: ({ data }) => {
          this.units.set(data.units);
          this.technicians.set(data.technicians);
        },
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
      this.proofFiles = [];
      this.causeCode = '';
      this.resolutionCode = '';
      this.firstContact = '';
      this.macro = '';
      this.panel.set('note');
    } else this.save('transitions', { toStatus: action.target });
  }

  sendFeedback() {
    if (this.rating === null || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.service
      .feedback(this.ticket().id, this.rating >= 4, this.feedbackNote.trim(), this.rating)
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
    this.save(
      'transitions',
      {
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
      },
      this.resolving ? this.proofFiles : [],
    );
  }

  get resolving() {
    return this.selected?.target === 'RESOLVED';
  }

  get canSubmitNote() {
    return this.resolving
      ? Boolean(
          this.resolutionCode &&
          (this.causeCode || this.cause.trim()) &&
          this.note.trim().length >= 20 &&
          (!this.ticket().requireResolutionImage ||
            this.proofFiles.some((file) => file.type.startsWith('image/'))),
        )
      : !!this.note.trim();
  }

  applyMacro(code: string) {
    this.macro = code;
    if (!code) return;
    this.resolutionCode = code;
    this.note = this.i18n.text('ticket_macro_' + code);
  }

  assign() {
    if (this.panel() === 'priority') this.save('priority', { priority: this.priority });
    else if (this.panel() === 'transfer')
      this.save('transfer', { unitId: this.unitId, note: this.note.trim() });
    else this.save('routing', { unitId: this.unitId, assigneeId: this.assigneeId });
  }

  save(
    action: 'transitions' | 'routing' | 'claim' | 'transfer' | 'priority',
    data: Record<string, Value>,
    files: File[] = [],
  ) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.service
      .ticketAction(
        this.ticket().id,
        this.panel() ? this.openedVersion : Number(this.ticket()['version']),
        action,
        data,
        files,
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
