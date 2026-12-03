import { ConfirmDialogs } from '../../shared/ui/confirm-modal';
import { FilterToolbar, SurfaceCard } from '../../shared/ui/work-surfaces';
import { CustomSelect } from '../../shared/ui/custom-select';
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
import { I18n, Translate, errorKey } from '../../core/i18n/i18n';
import {
  Article,
  ArticleActivity,
  ArticleForm,
  ArticleStatus,
  ArticleSort,
  ArticleType,
  FeedbackReason,
  PrivateFeedback,
  KnowledgeService,
} from './knowledge.service';
import { Loading } from '../../shared/ui/loading';
import { BaseDrawer } from '../../shared/ui/base-drawer';
import { HelpArticles } from '../help-center/help-articles';
import { ArticleEditor } from './article-editor';
import { EntityMark } from '../../shared/ui/entity-mark';
import { HelpSearchSuggestions } from './help-search-suggestions';
import { ArticleContent } from './article-content';
import { PageStepper } from '../../shared/ui/page-stepper';
import { WorkspaceService } from '../../shared/data/workspace.service';
import { Row } from '../../shared/data/workspace.types';
import { ticketReference } from '../../shared/data/workspace-labels';

type Topic = 'published' | 'public' | 'internal' | 'mine' | 'review';
const empty = (): ArticleForm => ({
  title: '',
  body: '',
  categoryId: null,
  visibility: 'INTERNAL',
  contentType: 'GUIDE',
  images: [],
});

@Component({
  imports: [
    FilterToolbar,
    SurfaceCard,
    CustomSelect,
    DatePipe,
    NgTemplateOutlet,
    FormsModule,
    RouterLink,
    Translate,
    Loading,
    BaseDrawer,
    HelpArticles,
    HelpSearchSuggestions,
    EntityMark,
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
  private readonly i18n = inject(I18n);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(KnowledgeService);
  private readonly tickets = inject(WorkspaceService);
  private readonly destroy = inject(DestroyRef);
  private readonly compose = viewChild.required<ElementRef<HTMLDialogElement>>('compose');
  private readonly preview = viewChild.required<ElementRef<HTMLDialogElement>>('articlePreview');
  private readonly filters = new Subject<void>();
  private editingId?: number;
  private baseline = '';
  private previewSerial = 0;
  readonly rows = signal<Article[]>([]);
  readonly faq = computed(() => this.publicOnly() && this.crumb() === 'frequently_asked');
  readonly faqTopics = [
    { code: 'NETWORK', icon: 'bi-wifi' },
    { code: 'SOFTWARE', icon: 'bi-window' },
    { code: 'ACCOUNT', icon: 'bi-person-lock' },
    { code: 'HARDWARE', icon: 'bi-pc-display' },
  ] as const;
  readonly faqTerms = ['account', 'network', 'printer'];
  readonly topicCounts = signal<Record<string, { id: number; count: number }>>({});
  suggest(term: string) {
    this.query = this.i18n.text('faq_term_' + term);
    this.setCategory(null);
  }
  readonly searchFocused = signal(false);
  readonly articleTypes = ['FAQ', 'GUIDE', 'PROCEDURE', 'ANNOUNCEMENT'] as const;
  readonly blogType = signal<Exclude<ArticleType, 'FAQ'> | 'BLOG'>('BLOG');
  readonly listType = computed(() =>
    this.faq() ? 'FAQ' : this.publicOnly() ? this.blogType() : undefined,
  );
  readonly feedbackReasons: FeedbackReason[] = ['OUTDATED', 'UNCLEAR', 'STILL_FAILS'];
  readonly feedbackArticle = signal<number | null>(null);
  readonly feedbackBusy = signal(false);
  readonly privateEntries = signal<PrivateFeedback[] | null>(null);
  reason: FeedbackReason | null = null;
  feedbackBody = '';
  backLink(article: Article) {
    return this.publicOnly() && article.contentType === 'FAQ' ? '/help-center/faq' : this.basePath;
  }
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
  readonly copyStatus = signal('');
  private copyTimer?: ReturnType<typeof setTimeout>;
  private readonly confirms = inject(ConfirmDialogs);
  readonly topic = signal<Topic>('published');
  readonly sort = signal<ArticleSort>('newest');
  readonly categoryId = signal<number | null>(null);
  readonly page = signal(1);
  readonly pages = signal(1);
  readonly related = signal<Article[]>([]);
  readonly account = this.session.account;
  readonly moderator = computed(
    () => this.session.hasRole('ADMIN') && this.session.can('knowledge:review'),
  );
  readonly contributor = computed(
    () =>
      this.moderator() ||
      (!this.publicOnly() &&
        this.session.hasRole('TECHNICIAN') &&
        this.session.can('knowledge:contribute')),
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
  get basePath() {
    return this.publicOnly() ? '/help-center/knowledge' : '/admin-management/knowledge';
  }

  async ngOnInit() {
    this.destroy.onDestroy(() => clearTimeout(this.copyTimer));
    await this.session.initialize().catch(() => undefined);
    if (this.destroy.destroyed) return;
    if (this.faq())
      this.service
        .publicTopics()
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe({
          next: ({ data }) =>
            this.topicCounts.set(Object.fromEntries(data.map((row) => [row.code, row]))),
          error: () => {},
        });
    this.service
      .categories()
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: ({ data }) => this.categories.set(data),
        error: () => {},
      });
    this.filters
      .pipe(
        debounceTime(300),
        switchMap(() => {
          this.loading.set(true);
          this.error.set('');
          const topic = this.topic();
          return this.service
            .list(this.query, {
              publicOnly: this.publicOnly(),
              type: this.listType(),
              categoryId: this.categoryId(),
              sort: this.sort(),
              page: this.page(),
              limit: 12,
              scope: topic === 'mine' || topic === 'review' ? topic : 'published',
              visibility:
                topic === 'public' ? 'PUBLIC' : topic === 'internal' ? 'INTERNAL' : undefined,
            })
            .pipe(
              catchError((err) => {
                this.error.set(errorKey(err));
                return EMPTY;
              }),
              finalize(() => this.loading.set(false)),
            );
        }),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe(({ data, meta }) => {
        const pages = meta?.totalPages ?? 1;
        this.pages.set(pages);
        if (this.page() > pages) this.movePage(pages);
        else this.rows.set(data);
      });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroy)).subscribe((params) => {
      const id = params.get('id');
      this.current.set(null);
      this.resetReaderFeedback();
      this.related.set([]);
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
              this.loadRelated(data);
            },
            error: (err) => this.error.set(errorKey(err)),
          });
      }
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroy)).subscribe((params) => {
      if (this.id()) return;
      this.query = params.get('q') ?? '';
      const category = Number(params.get('categoryId'));
      if (Number.isSafeInteger(category) && category > 0) this.categoryId.set(category);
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
    this.filters.next();
  }
  setTopic(topic: Topic) {
    this.topic.set(topic);
    this.categoryId.set(null);
    this.filter();
  }
  setCategory(id: number | null) {
    this.categoryId.set(id);
    this.filter();
  }
  movePage(page: number) {
    this.page.set(page);
    this.filters.next();
  }
  loadRelated(article: Article) {
    this.related.set([]);
    if (!article.categoryId) return;
    this.service
      .list('', {
        publicOnly: this.publicOnly(),
        categoryId: article.categoryId,
        scope: 'published',
        sort: 'newest',
        limit: 6,
      })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: ({ data }) => {
          if ((this.quickArticle() ?? this.current())?.id === article.id)
            this.related.set(data.filter((row) => row.id !== article.id).slice(0, 3));
        },
        error: () => {},
      });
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
    this.resetReaderFeedback();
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
            this.loadRelated(data);
          }
        },
        error: (err) => {
          if (serial === this.previewSerial) this.readingError.set(errorKey(err));
        },
      });
  }
  closePreview() {
    const drawer = this.preview().nativeElement;
    if (drawer.open) drawer.close();
  }
  resetPreview() {
    this.previewSerial++;
    this.quickArticle.set(null);
    if (this.current()) this.loadRelated(this.current()!);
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

  resetReaderFeedback() {
    this.copyStatus.set('');
    this.feedbackArticle.set(null);
    this.privateEntries.set(null);
    this.reason = null;
    this.feedbackBody = '';
  }
  openNegativeFeedback(article: Article) {
    this.feedbackArticle.set(article.id);
    this.record(article, false);
  }
  sendPrivateFeedback(article: Article) {
    if (!this.reason || this.feedbackBusy()) return;
    this.feedbackBusy.set(true);
    this.readingError.set('');
    this.service
      .sendFeedback(article.id, this.reason, this.feedbackBody.trim())
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.feedbackBusy.set(false)),
      )
      .subscribe({
        next: () => {
          this.feedbackArticle.set(null);
          this.reason = null;
          this.feedbackBody = '';
          this.feedback.set('knowledge_private_saved');
        },
        error: (error) => this.readingError.set(errorKey(error)),
      });
  }
  readPrivateFeedback(article: Article) {
    this.readingError.set('');
    this.service
      .privateFeedback(article.id)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: ({ data }) => {
          if ((this.quickArticle() ?? this.current())?.id === article.id)
            this.privateEntries.set(data);
        },
        error: (error) => this.readingError.set(errorKey(error)),
      });
  }
  async copy(article: Article) {
    const path =
      article.visibility === 'PUBLIC' ? '/help-center/knowledge' : '/admin-management/knowledge';
    try {
      await navigator.clipboard.writeText(new URL(path + '/' + article.id, document.baseURI).href);
      this.copyStatus.set('knowledge_link_copied');
      clearTimeout(this.copyTimer);
      this.copyTimer = setTimeout(() => this.copyStatus.set(''), 3200);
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
          contentType: article.contentType,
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
      if (this.publicOnly() && status !== 'PUBLISHED') return;
      if (id !== Number(this.id())) await this.router.navigate([this.basePath, id]);
      else
        this.current.set(
          (await firstValueFrom(this.service.find(String(id), this.publicOnly()))).data,
        );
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

  async askRemove(row: Article) {
    if (
      this.saving() ||
      !(await this.confirms.ask({
        title: 'knowledge_delete_confirm',
        message: row.title,
        accept: 'delete_action',
        danger: true,
      }))
    )
      return;
    this.saving.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.service.archive(row.id));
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
