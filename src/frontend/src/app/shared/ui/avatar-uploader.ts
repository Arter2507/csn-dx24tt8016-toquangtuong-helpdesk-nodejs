import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { Translate } from '../../core/i18n/i18n';

@Component({
  selector: 'app-avatar-uploader',
  imports: [Translate],
  template: `
    <div
      class="avatar-uploader"
      [class.avatar-over]="over()"
      (dragover)="drag($event)"
      (dragleave)="over.set(false)"
      (drop)="drop($event)"
    >
      <div class="avatar-preview">
        @if (preview(); as url) {
          <img [src]="url" alt="" />
        } @else {
          <i class="bi bi-person" aria-hidden="true"></i>
        }
        <button
          class="icon-button"
          [disabled]="disabled()"
          type="button"
          [attr.aria-label]="'avatar_select' | t"
          [title]="'avatar_select' | t"
          (click)="picker.click()"
        >
          <i class="bi bi-camera" aria-hidden="true"></i>
        </button>
      </div>
      <div>
        <strong>{{ 'avatar' | t }}</strong>
        <p class="muted">{{ 'avatar_drop_help' | t }}</p>
        <input
          #picker
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          (change)="pick(picker)"
        />
        <button class="text-button" type="button" [disabled]="disabled()" (click)="picker.click()">
          {{ 'avatar_select' | t }}
        </button>
        @if (preview()) {
          <button class="text-button" type="button" [disabled]="disabled()" (click)="remove()">
            {{ 'avatar_remove' | t }}
          </button>
        }
        @if (error()) {
          <p class="notice error" role="alert">{{ 'api_AVATAR_INVALID' | t }}</p>
        }
      </div>
    </div>
  `,
})
export class AvatarUploader {
  readonly source = input('');
  readonly disabled = input(false);
  readonly changed = output<File | null>();
  readonly over = signal(false);
  readonly error = signal(false);
  private readonly pendingUrl = signal<string | null>(null);
  readonly preview = computed(() => this.pendingUrl() ?? this.source());

  constructor() {
    inject(DestroyRef).onDestroy(() => this.revoke());
  }

  drag(event: DragEvent) {
    event.preventDefault();
    this.over.set(!this.disabled());
  }

  drop(event: DragEvent) {
    event.preventDefault();
    this.over.set(false);
    this.choose(event.dataTransfer?.files.item(0));
  }

  pick(input: HTMLInputElement) {
    this.choose(input.files?.item(0));
    input.value = '';
  }

  private choose(file?: File | null) {
    if (!file || this.disabled()) return;
    const invalid =
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      !file.size ||
      file.size > 2_000_000;
    this.error.set(invalid);
    if (invalid) return;
    this.revoke();
    this.pendingUrl.set(URL.createObjectURL(file));
    this.changed.emit(file);
  }

  remove() {
    this.revoke();
    this.pendingUrl.set('');
    this.error.set(false);
    this.changed.emit(null);
  }

  private revoke() {
    const url = this.pendingUrl();
    if (url) URL.revokeObjectURL(url);
  }
}
