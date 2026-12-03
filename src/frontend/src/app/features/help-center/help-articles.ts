import { Component, DestroyRef, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Translate, errorKey } from '../../core/i18n/i18n';
import { Article, ArticleActivity, KnowledgeService } from '../knowledge/knowledge.service';

@Component({
  selector: 'app-help-articles',
  imports: [RouterLink, Translate],
  template: `
    <ul class="help-articles">
      @for (article of articles(); track article.id) {
        <li>
          <details #item (toggle)="item.open && load(article.id)">
            <summary>
              {{ article.title }} <i class="bi bi-chevron-down" aria-hidden="true"></i>
            </summary>
            <div class="help-article-answer">
              <p>{{ article.excerpt }}</p>
              <div class="iam-actions">
                <a [routerLink]="['/help-center/knowledge', article.id]">
                  {{ 'help_open_guide' | t }} <i class="bi bi-arrow-right" aria-hidden="true"></i>
                </a>
                <button type="button" class="secondary" (click)="vote(article.id, true)">
                  <i class="bi bi-hand-thumbs-up" aria-hidden="true"></i>
                  {{ 'feedback_helpful' | t }} ({{
                    stats()[article.id]?.helpfulCount ?? article.helpfulCount
                  }})
                </button>
                <button type="button" class="secondary" (click)="vote(article.id, false)">
                  <i class="bi bi-hand-thumbs-down" aria-hidden="true"></i>
                  {{ 'knowledge_not_helpful' | t }} ({{
                    stats()[article.id]?.unhelpfulCount ?? article.unhelpfulCount
                  }})
                </button>
              </div>
              @if (messages()[article.id]; as message) {
                <p role="status">{{ message | t }}</p>
              }
            </div>
          </details>
        </li>
      } @empty {
        <li class="muted">{{ 'no_matching_results' | t }}</li>
      }
    </ul>
  `,
})
export class HelpArticles {
  readonly articles = input.required<Article[]>();
  readonly stats = signal<Partial<Record<number, ArticleActivity>>>({});
  readonly messages = signal<Partial<Record<number, string>>>({});
  private readonly seen = new Set<number>();
  private readonly service = inject(KnowledgeService);
  private readonly destroy = inject(DestroyRef);

  load(id: number) {
    if (this.seen.has(id)) return;
    this.seen.add(id);
    this.service
      .activity(id)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: ({ data }) => this.stats.update((rows) => ({ ...rows, [id]: data })),
        error: () => this.seen.delete(id),
      });
  }
  vote(id: number, helpful: boolean) {
    this.service
      .activity(id, helpful)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: ({ data }) => {
          this.stats.update((rows) => ({ ...rows, [id]: data }));
          this.messages.update((rows) => ({ ...rows, [id]: 'knowledge_feedback_saved' }));
        },
        error: (error) => this.messages.update((rows) => ({ ...rows, [id]: errorKey(error) })),
      });
  }
}
