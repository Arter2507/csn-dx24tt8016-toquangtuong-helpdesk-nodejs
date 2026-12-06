import { Component, input } from '@angular/core';
import { Article } from './knowledge.service';

@Component({
  selector: 'app-article-cover',
  host: { '[attr.aria-hidden]': 'true' },
  template: `
    <img [src]="'/api/v1/knowledge/' + article().id + '/cover'" alt="" loading="lazy" />
  `,
  styles: [
    `
      :host {
        display: grid;
        place-items: center;
        overflow: hidden;
        border-radius: 8px;
        background: linear-gradient(145deg, var(--ds-primary-soft), var(--ds-surface));
        color: var(--ds-primary);
      }
      img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        min-height: 0;
      }
    `,
  ],
})
export class ArticleCover {
  readonly article = input.required<Article>();
}
