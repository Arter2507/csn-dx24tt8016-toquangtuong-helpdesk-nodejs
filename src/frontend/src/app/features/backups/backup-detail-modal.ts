import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, ElementRef, input, output, viewChild } from '@angular/core';
import { Translate } from '../../core/i18n/i18n';
import { BackupJob } from './backup-scheduler';

@Component({
  selector: 'app-backup-detail-modal',
  imports: [DatePipe, DecimalPipe, Translate],
  template: `
    <dialog
      #modal
      class="center-modal backup-detail-modal"
      aria-labelledby="backup-detail-title"
      (close)="closed.emit()"
    >
      @if (job(); as record) {
        <header class="center-modal-header">
          <div>
            <h2 id="backup-detail-title">{{ 'backup_detail_title' | t }}</h2>
            <span
              class="badge badge-dot"
              [attr.data-tone]="
                record.status === 'completed'
                  ? 'success'
                  : record.status === 'failed'
                    ? 'danger'
                    : 'neutral'
              "
            >
              {{ 'backup_status_' + record.status | t }}
            </span>
          </div>
          <button
            class="icon-button"
            type="button"
            (click)="close()"
            [attr.aria-label]="'close' | t"
          >
            <i class="bi bi-x-lg" aria-hidden="true"></i>
          </button>
        </header>
        <dl class="center-modal-body backup-detail-fields">
          <div>
            <dt>{{ 'backup_created_at' | t }}</dt>
            <dd>{{ record.createdAt | date: 'dd/MM/yyyy HH:mm:ss' : '+0700' }}</dd>
          </div>
          <div>
            <dt>{{ 'backup_method' | t }}</dt>
            <dd>{{ 'backup_' + record.kind | t }}</dd>
          </div>
          <div>
            <dt>{{ 'backup_size' | t }}</dt>
            <dd>
              {{ record.size == null ? '—' : (record.size / 1024 | number: '1.0-1') + ' KB' }}
            </dd>
          </div>
          <div>
            <dt>{{ 'backup_format' | t }}</dt>
            <dd>{{ 'backup_zip_format' | t }}</dd>
          </div>
          <div>
            <dt>{{ 'backup_performer' | t }}</dt>
            <dd>{{ record.performedBy || '—' }}</dd>
          </div>
          @if (record.error) {
            <div>
              <dt>{{ 'status' | t }}</dt>
              <dd>{{ 'backup_error_' + record.error | t }}</dd>
            </div>
          }
        </dl>
        <footer class="center-modal-footer backup-detail-actions">
          <button
            type="button"
            class="modal-danger"
            (click)="archive.emit(record)"
            [disabled]="busy() || !canArchive()"
          >
            <i class="bi bi-trash" aria-hidden="true"></i> {{ 'backup_archive_action' | t }}
          </button>
          <button type="button" class="modal-secondary" autofocus (click)="close()">
            {{ 'close' | t }}
          </button>
          @if (record.status === 'completed') {
            <a class="modal-primary" [href]="download()" download>
              <i class="bi bi-download" aria-hidden="true"></i> {{ 'backup_download_zip' | t }}
            </a>
          }
        </footer>
      }
    </dialog>
  `,
  styles: `
    .backup-detail-modal {
      --center-width: 480px;
      --center-radius: 12px;
    }
    .backup-detail-fields {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.9rem 1rem;
      margin: 0;
    }
    dd {
      margin: 0.2rem 0 0;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    dt {
      color: var(--center-muted);
    }
    .badge {
      margin-block-start: 0.4rem;
    }
    .backup-detail-actions > :first-child {
      margin-inline-end: auto;
    }
  `,
})
export class BackupDetailModal {
  private readonly modal = viewChild.required<ElementRef<HTMLDialogElement>>('modal');
  readonly job = input<BackupJob | null>(null);
  readonly download = input('');
  readonly busy = input(false);
  readonly canArchive = input(false);
  readonly archive = output<BackupJob>();
  readonly closed = output<void>();

  open() {
    if (!this.modal().nativeElement.open) this.modal().nativeElement.showModal();
  }

  close() {
    this.modal().nativeElement.close();
  }
}
