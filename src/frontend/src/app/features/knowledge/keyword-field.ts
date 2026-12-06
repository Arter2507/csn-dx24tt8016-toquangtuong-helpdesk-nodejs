import { HttpClient, HttpParams } from '@angular/common/http';
import { Component, inject, input, model, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { ApiResponse } from '../../core/http/api-response';
import { Translate } from '../../core/i18n/i18n';

@Component({
  selector: 'app-keyword-field',
  imports: [Translate],
  styles: [
    `
      .tags {
        display: flex;
        flex-wrap: wrap;
        gap: 0.35rem;
      }
      .tag-entry {
        display: flex;
        align-items: center;
        gap: 0.4rem;
      }
      .tag-entry input {
        flex: 1;
        min-width: 0;
      }
      .tags .secondary {
        display: inline-flex;
        flex: 0 0 auto;
        align-items: center;
        gap: 0.3rem;
        height: 28px;
        min-height: 28px;
        padding: 0 0.75rem;
        font-size: 0.75rem;
      }
    `,
  ],
  template: `
    <div class="field">
      <span>{{ label() | t }}</span>
      <div class="tag-entry">
        <input
          [attr.aria-label]="label() | t"
          maxlength="120"
          [value]="text()"
          (input)="inputText($any($event.target).value)"
          (keydown.enter)="commit($event)"
          [placeholder]="'knowledge_keyword_hint' | t"
        />
        <button class="secondary" type="button" (click)="commit()">+</button>
      </div>
      <div class="tags">
        @for (tag of values(); track tag) {
          <button
            class="secondary"
            type="button"
            (click)="remove(tag)"
            [attr.aria-label]="('delete_action' | t) + ' ' + tag"
          >
            {{ tag }} ×
          </button>
        }
      </div>
      @if (suggestions()?.length) {
        <div class="tags">
          <button class="text-button" type="button" (click)="add(suggestions() ?? [])">
            <i class="bi bi-stars" aria-hidden="true"></i> {{ 'knowledge_keyword_extract' | t }}
          </button>
          @for (tag of suggestions(); track tag) {
            @if (!values().includes(tag)) {
              <button class="secondary" type="button" (click)="add([tag])">+ {{ tag }}</button>
            }
          }
        </div>
      }
    </div>
  `,
})
export class KeywordField {
  readonly source = input('');
  readonly label = input('knowledge_tags');
  readonly limit = input(12);
  readonly maxLength = input(40);
  readonly values = model<string[]>([]);
  readonly text = signal('');
  private readonly http = inject(HttpClient);
  readonly suggestions = toSignal(
    toObservable(this.source).pipe(
      debounceTime(250),
      distinctUntilChanged(),
      switchMap((q) =>
        q.trim().length < 2
          ? of([])
          : this.http
              .get<ApiResponse<string[]>>('/api/v1/knowledge/keywords', {
                params: new HttpParams().set('q', q.slice(0, 200)),
              })
              .pipe(
                map((res) => res.data),
                catchError(() => of([])),
              ),
      ),
    ),
  );
  add(words: string[]) {
    this.values.update((items) =>
      [
        ...new Set([
          ...items,
          ...words
            .map((x) => x.trim())
            .filter((x) => x.length >= 2 && x.length <= this.maxLength()),
        ]),
      ].slice(0, this.limit()),
    );
  }
  remove(word: string) {
    this.values.update((items) => items.filter((x) => x !== word));
  }
  inputText(value: string) {
    const parts = value.split(',');
    this.text.set(parts.pop() ?? '');
    if (parts.length) this.add(parts);
  }
  commit(event?: Event) {
    if (event instanceof KeyboardEvent && event.isComposing) return;
    event?.preventDefault();
    this.add([this.text()]);
    this.text.set('');
  }
}
