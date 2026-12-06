import { Component, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Translate, errorKey } from '../../core/i18n/i18n';
import { CustomSelect } from '../../shared/ui/custom-select';
import { ContentBase, ContentType, KnowledgeService } from './knowledge.service';

@Component({
  selector: 'app-content-type-manager',
  imports: [FormsModule, CustomSelect, Translate],
  styles: [
    `
      dialog {
        width: min(35rem, calc(100vw - 2rem));
        max-height: 85dvh;
        overflow: auto;
        color: var(--ds-text);
        background: var(--menu-surface, Canvas);
        border: 1px solid var(--ds-border);
        border-radius: 1rem;
        padding: 1.1rem;
      }
      dialog::backdrop {
        background: #10203766;
      }
      li {
        display: flex;
        gap: 0.6rem;
        justify-content: space-between;
        align-items: center;
        padding-block: 0.35rem;
      }
      ul {
        list-style: none;
        padding: 0;
        margin: 0;
      }
    `,
  ],
  template: `
    <button class="text-button" type="button" (click)="open()">
      <i class="bi bi-gear" aria-hidden="true"></i> {{ 'content_types_manage' | t }}
    </button>
    <dialog #modal [attr.aria-label]="'content_types_manage' | t">
      <header class="drawer-header">
        <h2>{{ 'content_types_manage' | t }}</h2>
        <button
          class="icon-button"
          type="button"
          (click)="modal.close()"
          [attr.aria-label]="'close' | t"
        >
          ×
        </button>
      </header>
      <div class="stack">
        <ul>
          @for (row of types(); track row.id) {
            <li>
              <span
                >{{ row.name }}
                @if (!row.isActive) {
                  <small class="badge">{{ 'content_type_hidden' | t }}</small>
                }
              </span>
              <button class="secondary" type="button" (click)="edit(row)">{{ 'edit' | t }}</button>
            </li>
          }
        </ul>
        <label class="field"
          >{{ 'name' | t }}
          <input maxlength="80" [(ngModel)]="name" [ngModelOptions]="{ standalone: true }" />
        </label>
        <label class="field"
          >{{ 'content_type_base' | t }}
          <select
            appCustomSelect
            [(ngModel)]="base"
            [ngModelOptions]="{ standalone: true }"
            [disabled]="!!id"
          >
            @for (kind of bases; track kind) {
              <option [value]="kind">{{ 'knowledge_type_' + kind | t }}</option>
            }
          </select>
        </label>
        <label class="checkbox-field"
          ><input type="checkbox" [(ngModel)]="active" [ngModelOptions]="{ standalone: true }" />
          {{ 'content_type_active' | t }}
        </label>
        @if (error()) {
          <p class="notice error" role="alert">{{ error() | t }}</p>
        }
        <div class="iam-actions">
          @if (id) {
            <button class="secondary" type="button" (click)="edit()">
              {{ 'content_type_add' | t }}
            </button>
          }
          <button
            class="primary"
            type="button"
            [disabled]="busy() || !name.trim()"
            (click)="save()"
          >
            {{ (id ? 'save_changes' : 'content_type_add') | t }}
          </button>
        </div>
      </div>
    </dialog>
  `,
})
export class ContentTypeManager {
  readonly types = input.required<ContentType[]>();
  readonly changed = output<void>();
  readonly bases: ContentBase[] = ['GUIDE', 'PROCEDURE', 'ANNOUNCEMENT'];
  private readonly modal = viewChild.required<ElementRef<HTMLDialogElement>>('modal');
  private readonly knowledge = inject(KnowledgeService);
  readonly busy = signal(false);
  readonly error = signal('');
  id?: number;
  name = '';
  base: ContentBase = 'GUIDE';
  active = true;
  open() {
    this.edit();
    this.modal().nativeElement.showModal();
  }
  edit(type?: ContentType) {
    this.error.set('');
    this.id = type?.id;
    this.name = type?.name ?? '';
    this.base = type?.baseType ?? 'GUIDE';
    this.active = type?.isActive ?? true;
  }
  async save() {
    if (!this.name.trim() || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(
        this.knowledge.saveType(
          { name: this.name, baseType: this.base, isActive: this.active },
          this.id,
        ),
      );
      this.edit();
      this.changed.emit();
    } catch (error) {
      this.error.set(errorKey(error));
    } finally {
      this.busy.set(false);
    }
  }
}
