import { ConfirmDialogs } from '../../shared/ui/confirm-modal';
import { FilterToolbar, SurfaceCard } from '../../shared/ui/work-surfaces';
import { CustomSelect } from '../../shared/ui/custom-select';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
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
  exhaustMap,
  EMPTY,
  finalize,
  firstValueFrom,
  fromEvent,
  map,
  startWith,
  Subject,
  switchMap,
  timer,
} from 'rxjs';
import { Session } from '../../core/auth/session';
import { I18n, Translate, errorKey } from '../../core/i18n/i18n';
import {
  Article,
  articlePath,
  ArticleActivity,
  ArticleForm,
  ArticleStatus,
  ArticleSort,
  LinkedGuideType,
  ContentType,
  FaqTopic,
  FeedbackReason,
  PrivateFeedback,
  KnowledgeService,
} from './knowledge.service';
import { Loading } from '../../shared/ui/loading';
import { BaseDrawer } from '../../shared/ui/base-drawer';
import { HelpArticles } from '../help-center/help-articles';
import { ArticleSelect } from './article-select';
import { KeywordField } from './keyword-field';
import { ContentTypeManager } from './content-type-manager';
import { ArticleEditor } from './article-editor';
import { EntityMark } from '../../shared/ui/entity-mark';
import { HelpSearchSuggestions } from './help-search-suggestions';
import { ArticleCover } from './article-cover';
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
    ArticleSelect,
    KeywordField,
    ContentTypeManager,
    ArticleContent,
    ArticleCover,
    PageStepper,
  ],
  templateUrl: './knowledge-page.html',
  styleUrls: [
    './knowledge-page.css',
    './knowledge-faq-directory.css',
    './knowledge-public.css',
    './knowledge-compose.css',
  ],
})
export class KnowledgePage implements OnInit {
  readonly id = input<string>();
  readonly publicOnly = input(false);
  readonly adminFaq = input(false);
  readonly crumb = input('knowledge');
  readonly session = inject(Session);
  private readonly i18n = inject(I18n);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(KnowledgeService);
  private readonly tickets = inject(WorkspaceService);
  private readonly destroy = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private get scrollPane() {
    return this.host.nativeElement.closest('main');
  }
  readonly showBackToTop = signal(false);
  private readonly compose = viewChild.required<ElementRef<HTMLDialogElement>>('compose');
  private readonly preview = viewChild.required<ElementRef<HTMLDialogElement>>('articlePreview');
  private readonly filters = new Subject<void>();
  private readonly more = new Subject<void>();
  private readonly sentinel = viewChild<ElementRef<HTMLElement>>('feedEnd');
  private readonly loadedCount = signal(0);
  readonly loadingMore = signal(false);
  readonly moreError = signal('');
  readonly autoLoad = typeof IntersectionObserver !== 'undefined';

  private editingId?: number;
  private baseline = '';
  private previewSerial = 0;
  readonly rows = signal<Article[]>([]);
  readonly faq = computed(() => this.publicOnly() && this.crumb() === 'frequently_asked');
  readonly faqTopics = signal<FaqTopic[]>([]);
  readonly articlePath = articlePath;
  readonly incident = signal<Pick<
    Article,
    'id' | 'title' | 'contentType' | 'excerpt' | 'incidentUntil'
  > | null>(null);
  readonly activeFaqTopic = computed(() =>
    this.faqTopics().find((topic) => topic.categoryIds.includes(this.current()?.categoryId ?? 0)),
  );
  topicIcon(code: string) {
    return (
      (
        {
          NETWORK: 'bi-wifi',
          SOFTWARE: 'bi-window',
          ACCOUNT: 'bi-person-lock',
          HARDWARE: 'bi-pc-display',
          EMAIL: 'bi-envelope',
          SECURITY: 'bi-shield-lock',
        } as Record<string, string>
      )[code] || 'bi-folder'
    );
  }
  topicTitle(topic: FaqTopic) {
    return ['NETWORK', 'SOFTWARE', 'ACCOUNT', 'HARDWARE'].includes(topic.code)
      ? this.i18n.text('faq_topic_' + topic.code)
      : topic.name;
  }
  readonly faqTerms = ['account', 'network', 'printer'];
  suggest(term: string) {
    this.query = this.i18n.text('faq_term_' + term);
    this.setCategory(null);
  }
  readonly searchFocused = signal(false);
  articleUrl(article: Article, usePublic = this.publicOnly()) {
    return usePublic
      ? articlePath(article)
      : '/admin-management/knowledge/' + (article.contentType === 'FAQ' ? 'faq/' : '') + article.id;
  }
  readonly contentTypes = signal<ContentType[]>([]);
  readonly contentTypeFilter = signal<number | null>(null);
  readonly mobilePreview = signal(false);
  readonly coverDrag = signal(false);
  readonly importingCover = signal(false);
  readonly articleEditor = viewChild(ArticleEditor);
  readonly tagTooLong = (tag: string) => tag.length > 40;
  readonly listType = computed<'FAQ' | 'BLOG'>(() => (this.faq() || this.adminFaq() ? 'FAQ' : 'BLOG'));
  incidentDate = '';
  typeOptions(current?: number | null) {
    return this.contentTypes().filter((item) => item.isActive || item.id === current);
  }
  relatedOption() {
    const row = this.editingArticle();
    return row?.relatedGuideId && row.relatedGuideTitle
      ? { id: row.relatedGuideId, title: row.relatedGuideTitle }
      : null;
  }
  async loadTypes(refresh = false) {
    try {
      const { data } = await firstValueFrom(this.service.contentTypes());
      if (this.destroy.destroyed) return;
      this.contentTypes.set(data);
      if (refresh) this.filters.next();
    } catch (error) {
      this.error.set(errorKey(error));
    }
  }
  typeFor(draft: ArticleForm) {
    return this.contentTypes().find((item) => item.id === draft.contentTypeId);
  }
  setType(draft: ArticleForm, id: number | null) {
    draft.contentTypeId = id;
    draft.contentType =
      this.typeFor(draft)?.baseType ?? (draft.contentType === 'FAQ' ? 'GUIDE' : draft.contentType);
    if (draft.contentType !== 'ANNOUNCEMENT') this.incidentChanged(draft, '');
  }
  async pinFaq(article: Article) {
    this.error.set('');
    try {
      await firstValueFrom(this.service.faqPin(article.id, !article.faqPinned));
      this.filters.next();
    } catch (error) {
      this.error.set(errorKey(error));
    }
  }
  readonly feedbackReasons: FeedbackReason[] = ['OUTDATED', 'UNCLEAR', 'STILL_FAILS'];
  readonly feedbackArticle = signal<number | null>(null);
  readonly feedbackBusy = signal(false);
  readonly privateEntries = signal<PrivateFeedback[] | null>(null);
  reason: FeedbackReason | null = null;
  feedbackBody = '';
  backLink(article: Article) {
    return this.publicOnly() && article.contentType === 'FAQ'
      ? '/help-center/faq'
      : !this.publicOnly() && article.contentType === 'FAQ'
        ? '/admin-management/knowledge/faq'
        : this.basePath;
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
  readonly pageSize = signal(6);
  readonly pageSizes = [6, 10, 25, 50, 100];
  readonly adminFaqPageSizes = [6, 12, 24];
  readonly deferredFeed = computed(() => this.publicOnly() && this.pageSize() >= 25);
  readonly hasMore = computed(() =>
    this.deferredFeed() &&
    this.loadedCount() < Math.min(this.pageSize(), this.total() - (this.page() - 1) * this.pageSize()),
  );
  readonly linkedGuideType = signal<LinkedGuideType | null>(null);
  readonly faqTopicTotal = computed(() => this.faqTopics().reduce((sum, topic) => sum + topic.count, 0));
  readonly total = signal(0);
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
    return this.publicOnly()
      ? '/help-center/guides'
      : this.adminFaq()
        ? '/admin-management/knowledge/faq'
        : '/admin-management/knowledge';
  }

  private readonly observeFeed = effect((onCleanup) => {
    const marker = this.sentinel()?.nativeElement;
    if (!marker || !this.autoLoad || this.loadedCount() === 0) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) this.loadMore();
    });
    observer.observe(marker);
    onCleanup(() => observer.disconnect());
  });

  loadMore() {
    if (this.hasMore() && !this.loadingMore()) this.more.next();
  }

  async ngOnInit() {
    this.destroy.onDestroy(() => clearTimeout(this.copyTimer));
    if (this.publicOnly() && !this.id()) {
      fromEvent(document, 'scroll', { capture: true, passive: true })
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe(({ target }) => {
          if (target === document || target === this.scrollPane) {
            this.showBackToTop.set(Math.max(window.scrollY, this.scrollPane?.scrollTop ?? 0) > 300);
          }
        });
    }
    await this.session.initialize().catch(() => undefined);
    if (this.destroy.destroyed) return;
    if (
      this.publicOnly() &&
      !this.route.snapshot.paramMap.has('id') &&
      this.route.snapshot.routeConfig?.path === 'help-center/knowledge'
    ) {
      void this.router.navigate([this.basePath], {
        queryParamsHandling: 'preserve',
        replaceUrl: true,
      });
      return;
    }
    if (!this.faq() && !this.adminFaq()) void this.loadTypes();
    if (this.faq())
      this.service
        .publicTopics()
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe({
          next: ({ data }) => this.faqTopics.set(data.filter((topic) => topic.count > 0)),
          error: () => {},
        });
    if (this.faq() && !this.route.snapshot.paramMap.has('id'))
      this.service
        .incident()
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe({
          next: ({ data }) => this.incident.set(data),
          error: () => {},
        });
    this.service
      .categories()
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: ({ data }) => this.categories.set(data),
        error: () => {},
      });
    this.filters.pipe(
      switchMap(() => {
        this.loading.set(true);
        this.loadingMore.set(false);
        this.error.set('');
        this.moreError.set('');
        this.loadedCount.set(0);
        const selectedPage = this.page();
        const size = this.publicOnly() || this.adminFaq() ? this.pageSize() : 12;
        const deferred = this.deferredFeed();
        const topic = this.topic();
        const term = this.query;
        const filters = {
          publicOnly: this.publicOnly(),
          type: this.faq() || this.adminFaq() || !this.publicOnly() || !term.trim() ? this.listType() : undefined,
          categoryId: this.categoryId(),
          contentTypeId: this.publicOnly() && term.trim() ? null : this.contentTypeFilter(),
          sort: this.sort(),
          linkedGuideType: this.faq() ? this.linkedGuideType() : null,
          scope: topic === 'mine' || topic === 'review' ? topic : 'published' as const,
          visibility: topic === 'public' ? 'PUBLIC' as const : topic === 'internal' ? 'INTERNAL' as const : undefined,
        };
        let offset = 0;
        return timer(300).pipe(
          switchMap(() => this.more.pipe(
            startWith(undefined),
            exhaustMap(() => {
              const append = offset > 0;
              if (append) {
                this.loadingMore.set(true);
                this.moreError.set('');
              }
              return this.service.list(term, {
                ...filters,
                page: selectedPage,
                limit: deferred ? (this.faq() ? 8 : 6) : size,
                pageSize: deferred ? size : undefined,
                batchOffset: deferred ? offset : undefined,
              }).pipe(
                map(({ data, meta }) => {
                  offset += data.length;
                  const pages = meta?.totalPages ?? 1;
                  this.pages.set(pages);
                  this.total.set(meta?.totalItems ?? data.length);
                  this.loadedCount.set(offset);
                  if (selectedPage <= pages) {
                    this.rows.update(rows => append
                      ? [...rows, ...data.filter(item => !rows.some(row => row.id === item.id))]
                      : data);
                  }
                  if (append && !data.length && this.hasMore()) {
                    this.moreError.set('knowledge_load_batch_failed');
                  }
                  return { selectedPage, pages };
                }),
                catchError((err) => {
                  if (append) this.moreError.set(errorKey(err));
                  else this.error.set(errorKey(err));
                  return EMPTY;
                }),
                finalize(() => {
                  this.loading.set(false);
                  this.loadingMore.set(false);
                }),
              );
            }),
          )),
        );
      }),
      takeUntilDestroyed(this.destroy),
    ).subscribe(({ selectedPage, pages }) => {
      if (selectedPage > pages) queueMicrotask(() => {
        if (!this.destroy.destroyed && this.page() === selectedPage) this.movePage(pages);
      });
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroy)).subscribe((params) => {
      const slug = params.get('id');
      const id = slug?.match(/^(\d+)(?:-|$)/)?.[1];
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
              if (this.route.snapshot.paramMap.get('id') !== slug) return;
              if (this.publicOnly() && this.router.url.split('?')[0] !== articlePath(data)) {
                void this.router.navigateByUrl(articlePath(data), { replaceUrl: true });
                return;
              }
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
      this.categoryId.set(Number.isSafeInteger(category) && category > 0 ? category : null);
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

  backToTop() {
    this.host.nativeElement.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
    const reducedMotion = document.documentElement.classList.contains('reduce-motion') ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const options: ScrollToOptions = { top: 0, behavior: reducedMotion ? 'auto' : 'smooth' };
    this.scrollPane?.scrollTo(options);
    window.scrollTo(options);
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
  setPageSize(size: number) {
    this.pageSize.set(size);
    this.filter();
    this.resetListScroll();
  }

  movePage(page: number) {
    if (page === this.page()) return;
    this.page.set(page);
    this.filters.next();
    this.resetListScroll();
  }

  private resetListScroll() {
    if (!this.publicOnly()) return;
    this.scrollPane?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }
  loadRelated(article: Article) {
    this.related.set([]);
    if (!article.categoryId) return;
    this.service
      .list('', {
        publicOnly: this.publicOnly(),
        categoryId: article.categoryId,
        type: article.contentType === 'FAQ' ? 'FAQ' : 'BLOG',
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
      article.visibility === 'PUBLIC' ? articlePath(article) : this.articleUrl(article, false);
    try {
      await navigator.clipboard.writeText(new URL(path, document.baseURI).href);
      this.copyStatus.set('knowledge_link_copied');
      clearTimeout(this.copyTimer);
      this.copyTimer = setTimeout(() => this.copyStatus.set(''), 3200);
    } catch {
      this.feedback.set('knowledge_copy_error');
    }
  }

  edit(article?: Article, initial = empty()) {
    if (!article && this.adminFaq())
      initial = { ...initial, contentType: 'FAQ', visibility: 'PUBLIC' };
    this.editorError.set('');
    this.editingId = article?.id;
    this.editingArticle.set(article ?? null);
    const draft = article
      ? {
          title: article.title,
          contentType: article.contentType,
          contentTypeId: article.contentTypeId ?? null,
          incidentUntil: article.incidentUntil ?? null,
          coverImage: article.coverImage ?? null,
          shortSummary: article.shortSummary ?? '',
          featured: article.featured ?? false,
          source: article.source ?? null,
          relatedGuideId: article.relatedGuideId ?? null,
          tags: article.tags ?? [],
          categoryId: article.categoryId,
          visibility: article.visibility,
          body: article.body ?? '',
          images: [...(article.images ?? [])],
        }
      : {
          ...initial,
          tags: initial.tags ?? [],
          shortSummary: initial.shortSummary ?? '',
          relatedGuideId: initial.relatedGuideId ?? null,
          contentTypeId:
            this.typeOptions().find((item) => item.baseType === initial.contentType)?.id ??
            this.typeOptions()[0]?.id ??
            null,
        };
    draft.tags ??= [];
    if (draft.contentType !== 'FAQ' && draft.contentTypeId)
      this.setType(draft, draft.contentTypeId);
    const date = draft.incidentUntil ? new Date(draft.incidentUntil) : null;
    this.incidentDate = date
      ? new Date(date.valueOf() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
      : '';
    this.mobilePreview.set(false);
    this.coverDrag.set(false);
    this.baseline = JSON.stringify(draft);
    this.form.set(draft);
    const modal = this.compose().nativeElement;
    if (!modal.open) modal.showModal();
  }
  coverDropped(event: DragEvent, draft: ArticleForm) {
    event.preventDefault();
    this.coverDrag.set(false);
    this.pickCover(event.dataTransfer?.files[0], draft);
  }
  pickCover(file: File | undefined, draft: ArticleForm) {
    if (!file) return;
    this.editorError.set('');
    if (
      !['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(file.type) ||
      !file.size ||
      file.size > 2 * 1024 * 1024
    ) {
      this.editorError.set('knowledge_cover_invalid');
      return;
    }
    this.importingCover.set(true);
    const reader = new FileReader();
    reader.addEventListener(
      'loadend',
      () => {
        this.importingCover.set(false);
        if (typeof reader.result === 'string' && this.form() === draft)
          this.form.set({ ...draft, coverImage: reader.result });
        else if (reader.error && this.form() === draft)
          this.editorError.set('knowledge_cover_invalid');
      },
      { once: true },
    );
    reader.readAsDataURL(file);
  }

  coverNeeded(draft: ArticleForm) {
    return (
      draft.contentType !== 'FAQ' &&
      !draft.coverImage &&
      (this.editingArticle()?.status !== 'PUBLISHED' || Boolean(this.editingArticle()?.coverImage))
    );
  }

  relatedGuidePath(article: Article) {
    return articlePath({
      id: article.relatedGuideId!,
      title: article.relatedGuideTitle!,
      contentType: article.relatedGuideType!,
    });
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
  incidentChanged(draft: ArticleForm, value: string) {
    this.incidentDate = value;
    const date = new Date(value);
    draft.incidentUntil = Number.isFinite(date.getTime()) ? date.toISOString() : null;
  }

  async save(draft: ArticleForm, status: ArticleStatus, unpublish = false) {
    if (
      this.saving() ||
      !draft.categoryId ||
      !draft.title.trim() ||
      !draft.body.trim() ||
      draft.body.length > (draft.contentType === 'FAQ' ? 1200 : 12000)
    )
      return;
    if (!unpublish && this.moderator() && this.editingArticle()?.status === 'PUBLISHED')
      status = 'PUBLISHED';
    if (this.importingCover() || (status !== 'DRAFT' && this.coverNeeded(draft))) {
      if (!this.importingCover()) this.editorError.set('api_KNOWLEDGE_COVER_REQUIRED');
      return;
    }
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
      const currentId = this.current()?.id;
      if (id !== currentId) await this.router.navigate([this.basePath, id]);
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
