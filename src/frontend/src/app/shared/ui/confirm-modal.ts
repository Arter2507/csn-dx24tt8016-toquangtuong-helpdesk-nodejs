import {
  AfterViewInit,
  ApplicationRef,
  Component,
  ElementRef,
  Injectable,
  createComponent,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Translate } from '../../core/i18n/i18n';
import { CustomSelect } from './custom-select';

interface Confirmation {
  title: string;
  message: string;
  params?: Record<string, string | number>;
  accept: string;
  cancel?: string;
  danger?: boolean;
  editActions?: { canSave: boolean };
  choices?: { id: string; label: string }[];
  choiceLabel?: string;
  reasonLabel?: string;
}

@Component({
  selector: 'app-confirm-modal',
  imports: [Translate, FormsModule, CustomSelect],
  template: `
    <dialog
      #dialog
      class="center-modal confirm-modal"
      aria-labelledby="confirm-modal-title"
      (cancel)="cancel($event)"
      (close)="done.emit(result)"
    >
      <header class="center-modal-header">
        <h2 id="confirm-modal-title">{{ options().title | t }}</h2>
        <button
          class="icon-button"
          type="button"
          [attr.aria-label]="'close' | t"
          (click)="dialog.close()"
        >
          <i class="bi bi-x-lg" aria-hidden="true"></i>
        </button>
      </header>
      <div class="center-modal-body">
        <p>{{ options().message | t: options().params }}</p>
        @if (options().reasonLabel; as label) {
          <label class="field">{{ label | t }}
            <textarea [(ngModel)]="choice" maxlength="500" required rows="3"></textarea>
          </label>
        }
        @if (options().choices; as choices) {
          <label class="field">
            {{ options().choiceLabel | t }}
            <select appCustomSelect data-searchable [(ngModel)]="choice">
              <option value="">{{ 'choose_option' | t }}</option>
              @for (item of choices; track item.id) {
                <option [value]="item.id">{{ item.label }}</option>
              }
            </select>
          </label>
        }
      </div>
      <footer class="center-modal-footer">
        <button type="button" class="modal-secondary" autofocus (click)="dialog.close()">
          {{ options().cancel ?? 'cancel' | t }}
        </button>
        @if (options().editActions; as actions) {
          <button type="button" class="modal-danger" (click)="accept('discard')">
            {{ 'confirm_without_saving' | t }}
          </button>
          <button
            type="button"
            class="modal-primary"
            [disabled]="!actions.canSave"
            (click)="accept('save')"
          >
            {{ 'save' | t }}
          </button>
        } @else {
          <button
            type="button"
            [class]="options().danger ? 'modal-danger' : 'modal-primary'"
            [disabled]="(!!options().choices || !!options().reasonLabel) && !choice.trim()"
            (click)="accept(choice.trim())"
          >
            {{ options().accept | t }}
          </button>
        }
      </footer>
    </dialog>
  `,
})
export class ConfirmModal implements AfterViewInit {
  readonly options = input.required<Confirmation>();
  readonly done = output<string | null>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  choice = '';
  result: string | null = null;

  ngAfterViewInit() {
    queueMicrotask(() => {
      if (this.dialog().nativeElement.isConnected) this.dialog().nativeElement.showModal();
    });
  }

  accept(result: string) {
    this.result = result;
    this.dialog().nativeElement.close();
  }

  cancel(event: Event) {
    event.preventDefault();
    this.dialog().nativeElement.close();
  }
}

@Injectable({ providedIn: 'root' })
export class ConfirmDialogs {
  private readonly app = inject(ApplicationRef);
  private active = false;

  leave(canSave: boolean) {
    return this.choose({
      title: 'confirm_discard_title',
      message: 'confirm_save_changes_question',
      accept: 'save',
      editActions: { canSave },
    });
  }

  discard() {
    return this.ask({
      title: 'confirm_discard_title',
      message: 'unsaved_drawer_changes',
      cancel: 'confirm_keep_editing',
      accept: 'confirm_discard_changes',
      danger: true,
    });
  }

  async ask(options: Confirmation) {
    return (await this.choose(options)) !== null;
  }

  choose(options: Confirmation): Promise<string | null> {
    if (this.active) return Promise.resolve(null);
    this.active = true;
    const modal = createComponent(ConfirmModal, { environmentInjector: this.app.injector });
    const host = modal.location.nativeElement as HTMLElement;
    modal.setInput('options', options);
    document.body.append(host);
    this.app.attachView(modal.hostView);
    return new Promise((resolve) => {
      modal.instance.done.subscribe((result) => {
        this.active = false;
        modal.destroy();
        host.remove();
        resolve(result);
      });
      modal.changeDetectorRef.detectChanges();
    });
  }
}
