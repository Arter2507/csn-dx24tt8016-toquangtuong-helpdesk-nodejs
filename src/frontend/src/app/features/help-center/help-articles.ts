import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Translate } from '../../core/i18n/i18n';
import { Article, articlePath } from '../knowledge/knowledge.service';

@Component({
  selector: 'app-help-articles',
  imports: [RouterLink, Translate],
  styles: [
    `
      .faq-link {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto auto;
        gap: 0.65rem;
        align-items: center;
        text-decoration: none;
        padding: 0.75rem;
        border-bottom: 1px solid var(--ds-border);
      }
      .faq-link:hover,
      .faq-link:focus-visible {
        background: var(--ds-surface-soft);
      }
      .faq-link small {
        display: block;
        overflow: hidden;
        display: -webkit-box;
        -webkit-line-clamp: 1;
        -webkit-box-orient: vertical;
        color: var(--ds-text-muted);
      }
      .faq-link strong:hover {
        text-decoration: underline;
      }
    `,
  ],
  template: `
    <ul class="help-articles">
      @for (article of articles(); track article.id) {
        <li>
          <a class="faq-link" [routerLink]="articlePath(article)">
            <span
              ><strong class="article-clamp-two">{{ article.title }}</strong>
              @if (article.excerpt) {
                <small>{{ article.excerpt }}</small>
              }
            </span>
            @if (article.errorCode) { <code class="badge article-error-code">{{ article.errorCode }}</code> }
            @else { <span></span> }
            <i class="bi bi-chevron-right"  aria-hidden="true"></i>
          </a>
        </li>
      } @empty {
        <li class="muted">{{ emptyKey() || 'no_matching_results' | t }}</li>
      }
    </ul>
  `,
})
export class HelpArticles {
  readonly articlePath = articlePath;
  readonly articles = input.required<Article[]>();
  readonly emptyKey = input('');
}
