import { DatePipe, NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  catchError,
  debounceTime,
  EMPTY,
  finalize,
  firstValueFrom,
  Subject,
  switchMap,
} from 'rxjs';
import { Session } from '../../core/auth/session';
import { Translate, errorKey } from '../../core/i18n/i18n';
import {
  Article,
  ArticleActivity,
  ArticleForm,
  ArticleStatus,
  KnowledgeService,
} from './knowledge.service';
import { Loading } from '../../shared/ui/loading';
import { RightDrawer } from '../../shared/ui/right-drawer';
import { HelpArticles } from '../help-center/help-articles';
import { ArticleEditor } from './article-editor';
import { ArticleContent } from './article-content';
import { PageStepper, pageOf } from '../../shared/ui/page-stepper';
import { WorkspaceService } from '../../shared/data/workspace.service';
import { Row } from '../../shared/data/workspace.types';
import { ticketReference } from '../../shared/data/workspace-labels';

type Topic = 'published' | 'public' | 'internal' | 'mine' | 'review';
const empty = (): ArticleForm => ({
  title: '',
  body: '',
  categoryId: null,
  visibility: 'INTERNAL',
  images: [],
});

@Component({
  imports: [
    DatePipe,
    NgTemplateOutlet,
    FormsModule,
    RouterLink,
    Translate,
    Loading,
    RightDrawer,
    HelpArticles,
    ArticleEditor,
    ArticleContent,
    PageStepper,
  ],
  templateUrl: './knowledge-page.html',
  styleUrl: './knowledge-page.css',
})
export class KnowledgePage implements OnInit {
  readonly id = input<string>();
  readonly publicOnly = input(false);
  readonly crumb = input('knowledge');
  readonly session = inject(Session);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(KnowledgeService);
  private readonly tickets = inject(WorkspaceService);
  private readonly destroy = inject(DestroyRef);
  private readonly compose = viewChild.required<ElementRef<HTMLDialogElement>>('compose');
  private readonly preview = viewChild.required<ElementRef<HTMLDialogElement>>('articlePreview');
  private readonly filters = new Subject<string>();
  private editingId?: number;
  private baseline = '';
  private previewSerial = 0;
  readonly rows = signal<Article[]>([]);
  readonly categories = signal<{ id: number; name: string }[]>([]);
  readonly current = signal<Article | null>(null);
  readonly quickArticle = signal<Article | null>(null);
  readonly form = signal<ArticleForm | null>(null);
  readonly editingArticle = signal<Article | null>(null);
  readonly loading = signal(true);
  readonly quickLoading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly editorError = signal('');
  readonly readingError = signal('');
  readonly feedback = signal('');
  readonly deleteTarget = signal<Article | null>(null);
  readonly topic = signal<Topic>('published');
  readonly sort = signal('recent');
  readonly categoryId = signal<number | null>(null);
  readonly page = signal(1);
  readonly account = this.session.account;
  readonly moderator = computed(() => !this.publicOnly() && this.session.hasRole('ADMIN'));
  readonly contributor = computed(
    () => this.moderator() || (!this.publicOnly() && this.session.hasRole('TECHNICIAN')),
  );
  readonly shareChoices = signal<Row[] | null>(null);
  readonly shareOpen = signal(false);
  readonly shareBusy = signal(false);
  readonly reference = ticketReference;
  shareId: number | null = null;
  query = '';

  readonly tabs = computed<Topic[]>(() =>
    this.publicOnly()
      ? ['published']
      : [
          'published',
          'public',
          'internal',
          ...(this.contributor() ? ['mine' as const] : []),
          ...(this.moderator() ? ['review' as const] : []),
        ],
  );
  readonly scopes = computed(() => {
    const mine = this.account()?.id;
    const rows = this.rows();
    const published = rows.filter((article) => article.status === 'PUBLISHED');
    return {
      published,
      public: published.filter((article) => article.visibility === 'PUBLIC'),
      internal: published.filter((article) => article.visibility === 'INTERNAL'),
      mine: rows.filter((article) => article.authorId === mine),
      review: rows.filter((article) => article.status === 'PENDING_REVIEW'),
    };
  });
  readonly categoryCounts = computed(() => {
    const totals = new Map<number, number>();
    for (const article of this.scopes()[this.topic()]) {
      if (article.categoryId)
        totals.set(article.categoryId, (totals.get(article.categoryId) ?? 0) + 1);
    }
    return totals;
  });
  readonly results = computed(() => {
    const category = this.categoryId();
    const sort = this.sort();
    const rows = this.scopes()[this.topic()].filter(
      (row) => !category || row.categoryId === category,
    );
    rows.sort(
      (a, b) =>
        (sort === 'popular' ? b.views - a.views : 0) ||
        Date.parse(b.updatedAt) - Date.parse(a.updatedAt) ||
        b.id - a.id,
    );
    return pageOf(rows, this.page(), 12);
  });

  get basePath() {
    return this.publicOnly() ? '/help-center/knowledge' : '/admin-management/knowledge';
  }

  async ngOnInit() {
    await this.session.initialize().catch(() => undefined);
    if (this.destroy.destroyed) return;
    this.service
      .categories()
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: ({ data }) => this.categories.set(data),
        error: () => {},
      });
    this.filters
      .pipe(
        debounceTime(180),
        switchMap((query) => {
          this.loading.set(true);
          this.error.set('');
          return this.service.listAll(query, this.publicOnly()).pipe(
            catchError((err) => {
              this.error.set(errorKey(err));
              return EMPTY;
            }),
            finalize(() => this.loading.set(false)),
          );
        }),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe((rows) => this.rows.set(rows));
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroy)).subscribe((params) => {
      const id = params.get('id');
      this.current.set(null);
      this.shareOpen.set(false);
      if (id) {
        this.loading.set(true);
        this.service
          .find(id, this.publicOnly())
          .pipe(
            takeUntilDestroyed(this.destroy),
            finalize(() => this.loading.set(false)),
          )
          .subscribe({
            next: ({ data }) => {
              this.current.set(data);
              this.record(data);
            },
            error: (err) => this.error.set(errorKey(err)),
          });
      }
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroy)).subscribe((params) => {
      if (this.id()) return;
      this.query = params.get('q') ?? '';
      this.filter();
      const source = Number(params.get('fromTicket'));
      if (this.contributor() && Number.isSafeInteger(source) && source > 0) {
        this.service
          .fromTicket(source)
          .pipe(takeUntilDestroyed(this.destroy))
          .subscribe({
            next: ({ data }) => this.edit(undefined, data),
            error: (err) => this.error.set(errorKey(err)),
          });
      }
    });
  }

  filter() {
    this.page.set(1);
    this.filters.next(this.query);
  }
  setTopic(topic: Topic) {
    this.topic.set(topic);
    this.categoryId.set(null);
    this.page.set(1);
  }
  setCategory(id: number | null) {
    this.categoryId.set(id);
    this.page.set(1);
  }
  articleLabel(a: Article) {
    return a.status === 'PUBLISHED'
      ? a.visibility === 'PUBLIC'
        ? 'knowledge_public'
        : 'knowledge_internal'
      : 'knowledge_status_' + a.status;
  }

  previewArticle(article: Article) {
    const serial = ++this.previewSerial;
    this.quickArticle.set(article);
    this.readingError.set('');
    this.shareOpen.set(false);
    this.quickLoading.set(true);
    this.preview().nativeElement.showModal();
    this.service
      .find(String(article.id), this.publicOnly())
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => {
          if (serial === this.previewSerial) this.quickLoading.set(false);
        }),
      )
      .subscribe({
        next: ({ data }) => {
          if (serial === this.previewSerial) {
            this.quickArticle.set(data);
            this.record(data);
          }
        },
        error: (err) => {
          if (serial === this.previewSerial) this.readingError.set(errorKey(err));
        },
      });
  }
  resetPreview() {
    this.previewSerial++;
    this.quickArticle.set(null);
    this.shareOpen.set(false);
  }
  private mergeActivity(id: number, activity: ArticleActivity) {
    this.rows.update((rows) => rows.map((row) => (row.id === id ? { ...row, ...activity } : row)));
    this.current.update((row) => (row?.id === id ? { ...row, ...activity } : row));
    this.quickArticle.update((row) => (row?.id === id ? { ...row, ...activity } : row));
  }
  record(article: Article, helpful?: boolean) {
    if (article.status !== 'PUBLISHED') return;
    this.service
      .activity(article.id, helpful)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: ({ data }) => {
          this.mergeActivity(article.id, data);
          if (helpful !== undefined) this.feedback.set('knowledge_feedback_saved');
        },
        error: (err) => {
          if (helpful !== undefined) this.readingError.set(errorKey(err));
        },
      });
  }

  async copy(article: Article) {
    const path =
      article.visibility === 'PUBLIC' ? '/help-center/knowledge' : '/admin-management/knowledge';
    try {
      await navigator.clipboard.writeText(new URL(path + '/' + article.id, document.baseURI).href);
      this.feedback.set('knowledge_link_copied');
    } catch {
      this.feedback.set('knowledge_copy_error');
    }
  }

  edit(article?: Article, initial = empty()) {
    this.editorError.set('');
    this.editingId = article?.id;
    this.editingArticle.set(article ?? null);
    const draft = article
      ? {
          title: article.title,
          categoryId: article.categoryId,
          visibility: article.visibility,
          body: article.body ?? '',
          images: [...(article.images ?? [])],
        }
      : initial;
    this.baseline = JSON.stringify(draft);
    this.form.set(draft);
    const modal = this.compose().nativeElement;
    if (!modal.open) modal.showModal();
  }
  readonly dirty = () => this.form() !== null && this.baseline !== JSON.stringify(this.form());
  async editFromList(id: number) {
    this.saving.set(true);
    this.error.set('');
    try {
      const { data } = await firstValueFrom(this.service.find(String(id)));
      if (!this.destroy.destroyed) this.edit(data);
    } catch (err) {
      this.error.set(errorKey(err));
    } finally {
      this.saving.set(false);
    }
  }
  async save(draft: ArticleForm, status: ArticleStatus) {
    if (
      this.saving() ||
      !draft.categoryId ||
      !draft.title.trim() ||
      !draft.body.trim() ||
      draft.body.length > 12000
    )
      return;
    if (this.moderator() && this.editingArticle()?.status === 'PUBLISHED') status = 'PUBLISHED';
    this.saving.set(true);
    this.editorError.set('');
    try {
      const { data } = await firstValueFrom(this.service.save(draft, this.editingId, status));
      if (this.destroy.destroyed) return;
      this.compose().nativeElement.close();
      this.form.set(null);
      this.feedback.set(
        status === 'DRAFT'
          ? 'knowledge_draft_saved'
          : status === 'PENDING_REVIEW'
            ? 'knowledge_sent_for_review'
            : 'knowledge_published_saved',
      );
      await this.refreshAfterChange(data.id, status);
    } catch (err) {
      this.editorError.set(errorKey(err));
    } finally {
      this.saving.set(false);
    }
  }

  private async refreshAfterChange(id: number, status: ArticleStatus) {
    if (this.id()) {
      if (id !== Number(this.id())) await this.router.navigate([this.basePath, id]);
      else this.current.set((await firstValueFrom(this.service.find(String(id)))).data);
    } else {
      if (status !== 'PUBLISHED' && this.topic() !== 'review') this.setTopic('mine');
      this.filter();
    }
  }
  async review(article: Article, action: 'approve' | 'return') {
    if (this.saving()) return;
    this.saving.set(true);
    this.readingError.set('');
    try {
      const { data } = await firstValueFrom(this.service.review(article.id, action));
      if (this.destroy.destroyed) return;
      const refreshed = (await firstValueFrom(this.service.find(String(data.id)))).data;
      this.quickArticle.update((row) => (row?.id === article.id ? refreshed : row));
      this.feedback.set(
        action === 'approve' ? 'knowledge_published_saved' : 'knowledge_draft_saved',
      );
      await this.refreshAfterChange(data.id, refreshed.status);
    } catch (err) {
      this.readingError.set(errorKey(err));
    } finally {
      this.saving.set(false);
    }
  }

  openShare() {
    this.shareOpen.set(true);
    this.shareChoices.set(null);
    this.shareId = null;
    this.readingError.set('');
    this.tickets
      .listAll('tickets', this.moderator() ? {} : { work: 1 })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (rows) =>
          this.shareChoices.set(
            rows.filter(
              (row) =>
                ['NEW', 'IN_PROGRESS', 'PENDING_CUSTOMER'].includes(String(row['status'])) &&
                (this.moderator() || row['assigneeId'] === this.account()?.id),
            ),
          ),
        error: (err) => this.readingError.set(errorKey(err)),
      });
  }
  async share(article: Article) {
    if (!this.shareId || this.shareBusy()) return;
    this.shareBusy.set(true);
    this.readingError.set('');
    try {
      await firstValueFrom(this.service.share(article.id, this.shareId));
      this.shareOpen.set(false);
      this.feedback.set('knowledge_link_added');
    } catch (err) {
      this.readingError.set(errorKey(err));
    } finally {
      this.shareBusy.set(false);
    }
  }

  askRemove(article: Article, dialog: HTMLDialogElement) {
    this.deleteTarget.set(article);
    dialog.showModal();
  }
  async remove() {
    const row = this.deleteTarget();
    if (!row || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.service.archive(row.id));
      this.deleteTarget.set(null);
      if (this.preview().nativeElement.open) this.preview().nativeElement.close();
      if (this.id()) await this.router.navigate([this.basePath]);
      else this.filter();
    } catch (err) {
      this.error.set(errorKey(err));
    } finally {
      this.saving.set(false);
    }
  }
}
