import { Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, map, of, switchMap, timer } from 'rxjs';
import { Session } from '../../core/auth/session';
import { Translate } from '../../core/i18n/i18n';
import { Article, ArticleType, KnowledgeService } from './knowledge.service';

@Component({
  selector: 'app-help-search-suggestions',
  imports: [RouterLink, Translate],
  styles: [
    `
      :host {
        display: block;
        position: absolute;
        z-index: 70;
        inset: calc(100% + 0.4rem) 0 auto;
      }
      .help-matches {
        display: grid;
        gap: 0.55rem;
        text-align: start;
        padding: 0.9rem;
        background: var(--menu-surface, Canvas);
        color: var(--ds-text, CanvasText);
        border: 1px solid var(--line, #cbd5e1);
        border-radius: 0.85rem;
        box-shadow: 0 16px 46px #18263639;
      }
      ul {
        list-style: none;
        margin: 0;
        padding: 0;
      }
      li a {
        display: grid;
        grid-template-columns: auto 1fr auto;
        align-items: center;
        gap: 0.55rem;
        padding: 0.5rem;
        border-radius: 0.5rem;
        text-decoration: none;
      }
      li a:hover,
      li a:focus-visible {
        background: var(--primary-soft, #e3eefb);
      }
      footer {
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem;
        align-items: center;
        border-top: 1px solid var(--line, #cbd5e1);
        padding-top: 0.5rem;
      }
      footer small {
        flex-basis: 100%;
      }
    `,
  ],
  template: `
    @if (active() && query().length >= 2) {
      <section class="help-matches" [attr.aria-label]="'help_search_matches' | t">
        <strong>{{ 'help_search_matches' | t }}</strong>
        @if (results(); as matches) {
          <ul>
            @for (article of matches; track article.id) {
              <li>
                <a [routerLink]="['/help-center/knowledge', article.id]">
                  <i class="bi bi-file-text" aria-hidden="true"></i>
                  <strong>{{ article.title }}</strong>
                  @if (article.category) {
                    <span class="badge">{{ article.category }}</span>
                  }
                </a>
              </li>
            } @empty {
              <li>{{ 'no_matching_results' | t }}</li>
            }
          </ul>
        } @else {
          <small role="status">{{ 'loading' | t }}</small>
        }
        <footer>
          <small>{{ 'help_search_more' | t }}</small>
          @if (session.can('ticket:create')) {
            <a
              class="secondary"
              routerLink="/help-center/tickets/new"
              [queryParams]="{ title: query(), categoryId: categoryId() }"
            >
              {{ 'help_search_create' | t }}
            </a>
          }
          @if (session.can('chat:create')) {
            <a
              class="secondary"
              routerLink="/help-center/live-support"
              [queryParams]="{ q: query() }"
              >{{ 'help_search_chat' | t }}</a
            >
          }
        </footer>
      </section>
    }
  `,
})
export class HelpSearchSuggestions {
  readonly term = input('');
  readonly active = input(false);
  readonly type = input<ArticleType | 'BLOG'>();
  readonly categoryId = input<number | null>(null);
  readonly session = inject(Session);
  private readonly knowledge = inject(KnowledgeService);
  readonly query = computed(() => this.term().trim().slice(0, 200));
  private readonly state = computed(() => ({
    query: this.query(),
    active: this.active(),
    type: this.type(),
    categoryId: this.categoryId(),
  }));
  private readonly matches = toSignal(
    toObservable(this.state).pipe(
      switchMap((state) =>
        !state.active || state.query.length < 2
          ? of(null)
          : timer(300).pipe(
              switchMap(() =>
                this.knowledge.list(state.query, {
                  publicOnly: true,
                  limit: 4,
                  suggestion: true,
                  type: state.type,
                  categoryId: state.categoryId,
                }),
              ),
              map(({ data }) => ({ state, data })),
              catchError(() => of({ state, data: [] as Article[] })),
            ),
      ),
    ),
  );
  readonly results = computed(() => {
    const response = this.matches();
    return response?.state === this.state() ? response.data : null;
  });
}
