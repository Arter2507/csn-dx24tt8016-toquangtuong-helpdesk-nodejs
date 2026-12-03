import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { I18n, Translate } from '../../core/i18n/i18n';
import { Session } from '../../core/auth/session';
import { Article, KnowledgeService } from '../knowledge/knowledge.service';
import { ticketReference, ticketStatuses } from '../../shared/data/workspace-labels';
import { WorkspaceService } from '../../shared/data/workspace.service';
import { Row } from '../../shared/data/workspace.types';
import { Preferences } from '../../core/preferences/preferences';
import { Loading } from '../../shared/ui/loading';
import { HelpArticles } from './help-articles';
import { HelpSearchSuggestions } from '../knowledge/help-search-suggestions';

@Component({
  imports: [RouterLink, Translate, Loading, HelpArticles, HelpSearchSuggestions, DatePipe],
  templateUrl: './help-home.html',
})
export class HelpHome implements OnInit {
  private readonly router = inject(Router);
  private readonly knowledge = inject(KnowledgeService);
  private readonly workspace = inject(WorkspaceService);
  private readonly preferences = inject(Preferences);
  private readonly destroy = inject(DestroyRef);
  readonly session = inject(Session);
  readonly i18n = inject(I18n);
  readonly popular = ['account', 'network', 'printer', 'software'];
  readonly articles = signal<Article[] | null>(null);
  readonly tickets = signal<Row[] | null>(null);
  readonly knowledgeFailed = signal(false);
  readonly ticketsFailed = signal(false);
  readonly searchTerm = signal('');
  readonly searchFocused = signal(false);
  readonly ticketReference = ticketReference;
  readonly status = (value: unknown) => ticketStatuses.find((entry) => entry.value === value);

  ngOnInit() {
    this.loadArticles();
    void this.session
      .initialize()
      .then(() => {
        if (!this.destroy.destroyed && this.session.can('ticket:list')) this.loadTickets();
      })
      .catch(() => undefined);
  }

  search(value: string) {
    void this.router.navigate(['/help-center/knowledge'], {
      queryParams: { q: value.trim() || null },
    });
  }

  loadArticles() {
    this.knowledgeFailed.set(false);
    this.knowledge
      .list('', { publicOnly: true, type: 'FAQ', sort: 'most_helpful', limit: 4 })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: ({ data }) => this.articles.set(data),
        error: () => this.knowledgeFailed.set(true),
      });
  }

  loadTickets() {
    this.ticketsFailed.set(false);
    this.workspace
      .list('tickets', {
        requesterId: this.session.account()?.id ?? this.preferences.account(),
        page: 1,
        pageSize: 3,
        sortBy: this.session.mode() === 'mysql' ? 'updatedAt' : 'id',
        sortOrder: 'desc',
      })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: ({ data }) => this.tickets.set(data),
        error: () => this.ticketsFailed.set(true),
      });
  }
}
