import { DatePipe } from '@angular/common';
import { Component, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { I18n, Translate, errorKey } from '../../core/i18n/i18n';
import { auditTime, merge, timer } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Session } from '../../core/auth/session';
import { WorkspaceService } from '../../shared/data/workspace.service';
import {
  ticketReference,
  ticketStatuses,
  ticketStatus,
  ticketPriorities,
} from '../../shared/data/workspace-labels';
import { Row, TicketAudit, TicketDetails } from '../../shared/data/workspace.types';
import { Loading } from '../../shared/ui/loading';
import { TicketSupplement } from './ticket-supplement';
import { TicketSla } from './ticket-sla';
import { TicketActions, TicketIntent } from './ticket-actions';
import { DrawerConversation } from './drawer-conversation';

import { Notifications } from '../notifications/notifications';
import { BaseDrawer } from '../../shared/ui/base-drawer';
import { AssignmentCountdown } from '../../shared/ui/assignment-countdown';

@Component({
  selector: 'app-quick-ticket',
  imports: [
    DatePipe,
    Translate,
    Loading,
    TicketActions,
    DrawerConversation,
    TicketSla,
    TicketSupplement,
    BaseDrawer,
    AssignmentCountdown,
  ],
  templateUrl: './quick-ticket.html',
})
export class QuickTicket {
  readonly names = input.required<Map<number, string>>();
  readonly scope = input.required<Record<string, string | null>>();
  readonly personal = input(false);
  readonly withConversation = input(true);
  readonly intent = signal<TicketIntent | null>(null);
  readonly changed = output<Row & TicketDetails>();
  private readonly service = inject(WorkspaceService);
  private readonly session = inject(Session);
  private readonly i18n = inject(I18n);
  private readonly router = inject(Router);
  private readonly actions = viewChild(TicketActions);
  private readonly supplement = viewChild(TicketSupplement);
  private readonly sla = viewChild(TicketSla);
  private readonly conversation = viewChild(DrawerConversation);
  readonly hasUnsaved = () =>
    Boolean(
      this.actions()?.dirty() ||
      this.supplement()?.dirty() ||
      this.sla()?.dirty() ||
      this.conversation()?.dirty(),
    );
  readonly account = this.session.account;
  canWriteGuide(ticket: Row & TicketDetails) {
    const account = this.account();
    return (
      this.secured() &&
      ['RESOLVED', 'CLOSED'].includes(String(ticket['status'])) &&
      (this.session.hasRole('ADMIN') ||
        (this.session.hasRole('TECHNICIAN') &&
          ticket.canProcess &&
          ticket['assigneeId'] === account?.id))
    );
  }
  async writeGuide(drawer: BaseDrawer, id: number) {
    if (await drawer.close())
      void this.router.navigate(['/admin-management/knowledge'], {
        queryParams: { fromTicket: id },
      });
  }
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  readonly ticket = signal<(Row & TicketDetails) | null>(null);
  readonly history = signal<TicketAudit[]>([]);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly historyError = signal('');
  readonly copied = signal(false);
  readonly copyError = signal(false);
  readonly reference = ticketReference;
  readonly ticketStatus = ticketStatus;
  private request = 0;
  secured() {
    return this.session.mode() === 'mysql';
  }
  constructor() {
    merge(inject(Notifications).ticketChanges, timer(30000, 30000))
      .pipe(auditTime(150), takeUntilDestroyed())
      .subscribe(() => {
        const row = this.ticket();
        if (!row || !this.dialog().nativeElement.open) return;
        this.load(row.id, this.request, false);
        this.loadHistory(row.id, this.request);
      });
  }
  status(value: unknown) {
    return ticketStatuses.find((status) => status.value === value)?.label;
  }
  priority(value: unknown) {
    return ticketPriorities.find((priority) => priority.value === value)?.label;
  }

  auditLabel(event: TicketAudit, row: Row & TicketDetails) {
    if (event.type === 'ASSIGNEE_CHANGED') {
      const name =
        event.newValue?.assignee?.name ??
        row.assignments?.find((value) => value.id === event.id)?.to?.name;
      if (name) return this.i18n.text('audit_assignment', { name });
      if (event.newValue?.assigneeId === null) return this.i18n.text('audit_unassigned');
    }
    if (event.type === 'PRIORITY_CHANGED') {
      return this.i18n.text('audit_priority', {
        from: this.i18n.text(this.priority(event.oldValue?.priority)),
        to: this.i18n.text(this.priority(event.newValue?.priority)),
      });
    }
    if (event.type === 'STATUS_CHANGED' && event.newValue?.status) {
      const status = this.i18n.text(this.status(event.newValue.status));
      if (status) return this.i18n.text('drawer_changed_status', { status });
    }
    return this.i18n.text('ticket_event_' + event.type.toLowerCase());
  }

  initials(name: unknown) {
    if (typeof name !== 'string' || !name.trim()) return '';
    const words = name.trim().split(/\s+/);
    return (
      words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words.at(-1)![0]
    ).toUpperCase();
  }

  priorityStyle(value: unknown) {
    return ticketPriorities.find((entry) => entry.value === value);
  }

  async copyLink(id: number) {
    const portal = this.personal() ? '/help-center/tickets' : '/admin-management/tickets';
    const path = this.router.serializeUrl(this.router.createUrlTree([portal, id, 'view']));
    try {
      await navigator.clipboard.writeText(new URL(path, document.baseURI).href);
      this.copyError.set(false);
      this.copied.set(true);
    } catch {
      this.copyError.set(true);
    }
  }

  async navigate(drawer: BaseDrawer, id: number) {
    if (await drawer.close()) {
      const portal = this.personal() ? '/help-center/tickets' : '/admin-management/tickets';
      void this.router.navigate([portal, id, 'view'], { queryParams: this.scope() });
    }
  }

  open(id: number, intent: TicketIntent | null = null) {
    this.reset();
    this.intent.set(intent);
    const request = this.request;
    this.dialog().nativeElement.showModal();
    this.busy.set(true);
    this.load(id, request, true);
    this.loadHistory(id, request);
  }

  refresh() {
    const row = this.ticket();
    if (row) this.load(row.id, this.request, false);
  }

  question(row: TicketDetails) {
    return (
      (row.history ?? []).filter((event) => event.status === 'PENDING_CUSTOMER').at(-1)?.note ??
      null
    );
  }

  private load(id: number, request: number, initial: boolean) {
    this.service.find('tickets', String(id)).subscribe({
      next: ({ data }) => {
        if (request === this.request) {
          this.ticket.set(data);
          this.busy.set(false);
        }
      },
      error: (error) => {
        if (request === this.request) {
          if (!initial) this.ticket.set(null);
          this.error.set(errorKey(error));
          this.busy.set(false);
        }
      },
    });
  }

  update(row: Row & TicketDetails) {
    const account = this.session.account();
    if (
      account?.role === 'TECHNICIAN' &&
      row['assigneeId'] !== account.id &&
      row['requesterId'] !== account.id
    ) {
      this.dialog().nativeElement.close();
      this.changed.emit(row);
      return;
    }
    this.ticket.set(row);
    this.changed.emit(row);
    this.loadHistory(row.id, this.request);
  }

  private loadHistory(id: number, request: number) {
    if (!this.secured()) return;
    this.service.ticketHistory(id).subscribe({
      next: ({ data }) => {
        if (request === this.request) this.history.set(data.slice(-6).reverse());
      },
      error: (error) => {
        if (request === this.request) this.historyError.set(errorKey(error));
      },
    });
  }

  reset() {
    this.request++;
    this.intent.set(null);
    this.ticket.set(null);
    this.history.set([]);
    this.error.set('');
    this.historyError.set('');
    this.copied.set(false);
    this.copyError.set(false);
  }
}
