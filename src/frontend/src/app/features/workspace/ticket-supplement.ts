import { Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { Translate, errorKey } from '../../core/i18n/i18n';
import { WorkspaceService } from '../../shared/data/workspace.service';

@Component({
  selector: 'app-ticket-supplement',
  imports: [FormsModule, Translate],
  template: `
    <section class="notice supplement-request">
      <h3>{{ 'supplement_title' | t }}</h3>
      @if (question()) {
        <p>{{ question() }}</p>
      }
      @if (!open()) {
        <button class="primary" type="button" (click)="open.set(true)">
          {{ 'supplement_title' | t }}
        </button>
      } @else {
        <form class="field" (ngSubmit)="submit()">
          <label class="field"
            >{{ 'supplement_reply' | t
            }}<textarea name="body" [(ngModel)]="body" maxlength="5000" required></textarea>
          </label>
          <label class="field"
            >{{ 'attachments' | t }}
            <input
              type="file"
              name="images"
              multiple
              accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
              (change)="selectFiles($event)"
            />
          </label>
          @if (error()) {
            <p class="notice error" role="alert">{{ error() | t }}</p>
          }
          <div class="iam-actions">
            <button
              class="primary"
              type="submit"
              [disabled]="busy() || !body.trim() || !validFiles"
            >
              {{ 'send' | t }}
            </button>
            <button
              class="secondary"
              type="button"
              [disabled]="busy()"
              (click)="open.set(false); files = []; validFiles = true; error.set('')"
            >
              {{ 'cancel' | t }}
            </button>
          </div>
        </form>
      }
    </section>
  `,
})
export class TicketSupplement {
  readonly id = input.required<number>();
  readonly version = input.required<number>();
  readonly question = input<string | null>(null);
  readonly submitted = output<void>();
  private readonly service = inject(WorkspaceService);
  readonly open = signal(false);
  readonly error = signal('');
  readonly busy = signal(false);
  body = '';
  files: File[] = [];
  validFiles = true;

  dirty() {
    return this.open() && (this.busy() || this.body.trim() !== '' || this.files.length > 0);
  }

  selectFiles(event: Event) {
    this.files = Array.from((event.target as HTMLInputElement).files ?? []);
    const tooMany = this.files.length > 5;
    this.validFiles =
      !tooMany && this.files.reduce((total, file) => total + file.size, 0) <= 50000000;
    this.error.set(
      tooMany
        ? 'you_can_attach_up_to_5_files_to_a_request'
        : this.validFiles
          ? ''
          : 'attachments_can_be_up_to_50_mb_in_total',
    );
  }

  submit() {
    if (this.busy() || !this.validFiles || !this.body.trim()) return;
    this.error.set('');
    this.busy.set(true);
    this.service
      .supplement(this.id(), this.version(), this.body.trim(), this.files)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => {
          this.body = '';
          this.files = [];
          this.open.set(false);
          this.submitted.emit();
        },
        error: (error) => this.error.set(errorKey(error)),
      });
  }
}
