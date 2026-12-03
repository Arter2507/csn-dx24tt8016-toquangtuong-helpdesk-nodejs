import { CustomSelect } from '../../shared/ui/custom-select';
import { Component, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { WorkspaceService } from '../../shared/data/workspace.service';
import { Category } from '../categories/interfaces/category';
import { Translate, errorKey } from '../../core/i18n/i18n';
import { Row, TicketDetails } from '../../shared/data/workspace.types';
import { TicketActions } from './ticket-actions';
import { Session } from '../../core/auth/session';

@Component({
  selector: 'app-ticket-quick-actions',
  imports: [CustomSelect, TicketActions, Translate, RouterLink, FormsModule],
  template: `
    @if (!assignOnly() || canAssign()) {
      <button
        type="button"
        [class]="iconOnly() || !assignOnly() ? 'icon-button' : 'text-button summary-add-assignee'"
        [attr.aria-label]="(assignOnly() ? 'dashboard_assign' : 'actions') | t"
        [title]="(assignOnly() ? 'dashboard_assign' : 'actions') | t"
        (click)="open($event, panel, actions)"
      >
        <i
          class="bi"
          [class]="assignOnly() ? 'bi-person-plus' : 'bi-three-dots'"
          aria-hidden="true"
        ></i>
        @if (assignOnly() && !iconOnly()) {
          {{ 'dashboard_assign' | t }}
        }
      </button>
    } @else if (!iconOnly()) {
      <span class="muted">{{ 'unassigned' | t }}</span>
    }
    <div class="ticket-quick-popover" popover="auto" #panel>
      <header>
        <strong>{{ (assignOnly() ? 'dashboard_assign' : 'actions') | t }}</strong>
        <button
          type="button"
          class="icon-button"
          [attr.aria-label]="'close' | t"
          (click)="panel.hidePopover()"
        >
          <i class="bi bi-x-lg" aria-hidden="true"></i>
        </button>
      </header>
      <app-ticket-actions
        #actions
        [ticket]="ticket()"
        [skipFeedback]="true"
        [assignOnly]="assignOnly()"
        (changed)="saved($event, panel)"
      />
      @if (!assignOnly() && !actions.panel()) {
        @if (moving()) {
          <form class="field quick-move" (ngSubmit)="move(panel)">
            <label
              >{{ 'folder_destination' | t }}
              <select
                appCustomSelect
                name="destination"
                [(ngModel)]="destination"
                [disabled]="saving()"
              >
                <option [ngValue]="null">{{ 'batch_choose' | t }}</option>
                @for (category of categories(); track category.id) {
                  @if (category.isActive && category.id !== ticket()['categoryId']) {
                    <option [ngValue]="category.id">
                      {{ categoryNames().get(category.id) ?? category.name }}
                    </option>
                  }
                }
              </select>
            </label>
            <div class="iam-actions">
              <button type="submit" class="primary" [disabled]="!destination || saving()">
                {{ 'folder_move' | t }}
              </button>
              <button
                type="button"
                class="text-button"
                [disabled]="saving()"
                (click)="moving.set(false); error.set('')"
              >
                {{ 'cancel' | t }}
              </button>
            </div>
            @if (error()) {
              <p class="notice error" role="alert">{{ error() | t }}</p>
            }
          </form>
        } @else {
          @if (canMove()) {
            <button type="button" class="text-button" (click)="startMove()">
              <i class="bi bi-folder-symlink" aria-hidden="true"></i>{{ 'folder_move' | t }}
            </button>
          }
          @if (folderLink()) {
            <a
              class="text-button"
              routerLink="/admin-management/tickets"
              [queryParams]="folderLink()"
              (click)="panel.hidePopover()"
              ><i class="bi bi-folder2-open" aria-hidden="true"></i
              >{{ 'folder_open_ticket_group' | t }}</a
            >
          }
        }
      }
    </div>
  `,
})
export class TicketQuickActions {
  private readonly session = inject(Session);
  private readonly service = inject(WorkspaceService);
  readonly ticket = input.required<Row & TicketDetails>();
  readonly assignOnly = input(false);
  readonly iconOnly = input(false);
  readonly folderLink = input<Record<string, string | number> | null>(null);
  readonly changed = output<Row & TicketDetails>();
  readonly categories = input<Category[]>([]);
  readonly categoryNames = input(new Map<number, string>());
  readonly moving = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  destination: number | null = null;
  private version = 0;

  canMove() {
    return (
      this.session.allows('ADMIN') &&
      this.session.can('category:manage') &&
      this.categories().some((item) => item.isActive && item.id !== this.ticket()['categoryId']) &&
      !['RESOLVED', 'CLOSED'].includes(String(this.ticket()['status'])) &&
      !this.ticket().mergedInto
    );
  }

  startMove() {
    this.destination = null;
    this.version = Number(this.ticket()['version']);
    this.error.set('');
    this.moving.set(true);
  }

  move(panel: HTMLElement) {
    if (!this.canMove() || !this.destination || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.service
      .ticketAction(this.ticket().id, this.version, 'classification', {
        categoryId: this.destination,
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: ({ data }) => this.saved(data, panel),
        error: (error) => this.error.set(errorKey(error)),
      });
  }

  canAssign() {
    return (
      this.session.mode() === 'mysql' &&
      this.session.can('ticket:assign') &&
      !this.ticket().mergedInto &&
      !['CLOSED', 'RESOLVED'].includes(String(this.ticket()['status']))
    );
  }

  open(event: Event, panel: HTMLElement, actions: TicketActions) {
    const anchor = (event.currentTarget as HTMLButtonElement).getBoundingClientRect();
    if (panel.matches(':popover-open')) {
      panel.hidePopover();
      return;
    }
    this.moving.set(false);
    actions.panel.set(null);
    actions.error.set('');
    if (this.assignOnly()) actions.openAssign();
    panel.showPopover();
    panel.style.left = Math.max(8, anchor.right - panel.offsetWidth) + 'px';
    panel.style.top =
      Math.min(anchor.bottom + 6, Math.max(8, window.innerHeight - panel.offsetHeight - 8)) + 'px';
    panel.style.bottom = '8px';
  }

  saved(ticket: Row & TicketDetails, panel: HTMLElement) {
    if (panel.matches(':popover-open')) panel.hidePopover();
    this.changed.emit(ticket);
  }
}
