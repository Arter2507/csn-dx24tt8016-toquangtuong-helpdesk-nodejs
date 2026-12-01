import { Component, computed, inject, input, ViewEncapsulation } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { articleHtml } from './article-html';
import type { ArticleImage } from './knowledge.service';

@Component({
  selector: 'app-article-content',
  template: `<div class="article-doc" [innerHTML]="safeHtml()"></div>`,
  styleUrl: './article-content.css',
  encapsulation: ViewEncapsulation.None,
})
export class ArticleContent {
  readonly body = input('');
  readonly images = input<ArticleImage[]>([]);
  private readonly sanitizer = inject(DomSanitizer);
  readonly safeHtml = computed(() => articleHtml(this.body(), this.images(), this.sanitizer));
}
