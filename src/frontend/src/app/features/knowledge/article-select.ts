import { Component, computed, inject, input, model, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { catchError, debounceTime, map, of, switchMap } from 'rxjs';
import { Translate } from '../../core/i18n/i18n';
import { CustomSelect } from '../../shared/ui/custom-select';
import { Article, KnowledgeService } from './knowledge.service';

type Option = Pick<Article, 'id' | 'title'>;
@Component({
  selector: 'app-article-select',
  imports: [FormsModule, CustomSelect, Translate],
  template: `
    <div class="field">
      <span>{{ label() | t }}</span>
      <select
        appCustomSelect
        [remoteSearch]="true"
        (selectSearch)="query.set($event)"
        [attr.aria-label]="label() | t"
        [ngModel]="value()"
        (ngModelChange)="choose($event)"
        [ngModelOptions]="{ standalone: true }"
      >
        <option [ngValue]="null">{{ 'optional' | t }}</option>
        @for (article of options(); track article.id) {
          <option [ngValue]="article.id">{{ article.title }}</option>
        }
      </select>
      @if (result()?.failed) {
        <small class="notice error">{{ 'knowledge_link_search_failed' | t }}</small>
      }
    </div>
  `,
})
export class ArticleSelect {
  readonly value = model<number | null>(null);
  readonly label = input('scenario_article');
  readonly guidesOnly = input(false);
  readonly initial = input<Option | null>(null);
  readonly query = signal('');
  private readonly service = inject(KnowledgeService);
  private readonly picked = signal<Option | undefined>(undefined);
  private readonly criteria = computed(() => ({ q: this.query(), guides: this.guidesOnly() }));
  readonly result = toSignal(
    toObservable(this.criteria).pipe(
      debounceTime(250),
      switchMap(({ q, guides }) =>
        this.service
          .linkOptions(q, guides)
          .pipe(
            map(({ data }) => ({ rows: data, failed: false })),
            catchError(() => of({ rows: [] as Option[], failed: true })),
          ),
      ),
    ),
  );
  readonly options = computed(() => {
    const items: Option[] = [...(this.result()?.rows ?? [])];
    const selected = this.picked() ?? this.initial();
    if (selected && selected.id === this.value() && !items.some((row) => row.id === selected.id))
      items.push(selected);
    return items;
  });
  choose(id: number | null) {
    this.picked.set(this.options().find((row) => row.id === id));
    this.value.set(id);
  }
}
