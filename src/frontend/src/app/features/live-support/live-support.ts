import { ArticleContent } from '../knowledge/article-content';
import { SurfaceCard } from '../../shared/ui/work-surfaces';
import { CustomSelect } from '../../shared/ui/custom-select';
import {
  afterEveryRender,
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
import { DatePipe } from '@angular/common';
import { HttpClient, HttpContext } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { auditTime, catchError, exhaustMap, filter, firstValueFrom, fromEvent, merge, of, timer } from 'rxjs';
import { ApiResponse } from '../../core/http/api-response';
import { silentRequest } from '../../core/http/network-progress';
import { I18n, Translate, errorKey } from '../../core/i18n/i18n';
import { Session } from '../../core/auth/session';
import { KnowledgeLinks } from '../knowledge/knowledge-links';
import { Article, ArticleType, articlePath } from '../knowledge/knowledge.service';
import { Attachment } from '../../shared/data/workspace.types';
import { EntityMark } from '../../shared/ui/entity-mark';
import { QuickTicket } from '../workspace/quick-ticket';
import { Notifications } from '../notifications/notifications';
import { WorkspaceService } from '../../shared/data/workspace.service';
import { RoutingOptions } from '../../shared/data/workspace.types';
import { BaseDrawer } from '../../shared/ui/base-drawer';

type ChatState = 'BOT' | 'WAITING_AGENT' | 'HUMAN' | 'CLOSED';
interface Chat {
  id: number;
  requesterName: string;
  dispatcherName: string | null;
  dispatcherHasAvatar?: boolean;
  dispatcherOnline?: boolean;
  state: ChatState;
  expiresAt: string;
  ticketId: number | null;
  ticketCode: string | null;
  rating: number | null;
  closeReason: 'IDLE' | 'DISPATCHER' | 'CONVERTED' | 'BOT_RESOLVED' | 'REQUESTER' | null;
  createdAt: string;
}
interface Message {
  id: number;
  sender: 'REQUESTER' | 'DISPATCHER' | 'BOT' | 'SYSTEM';
  body: string;
  createdAt: string;
  articleId?: number | null;
  articleTitle?: string | null;
  articleType?: ArticleType;
  attachments?: Attachment[] | null;
  quickReplies?: { label: string }[];
}
interface ChatDetail {
  session: Chat;
  messages: Message[];
  before: number | null;
  typingUntil?: string | null;
}
interface RequesterContext {
  requester: { name: string; email: string; department: string | null };
  tickets: { id: number; code: string; title: string; status: string }[];
}
const base = '/api/v1/live-support';
const normalize = (text: string) =>
  text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');

@Component({
  imports: [
    ArticleContent,
    SurfaceCard,
    CustomSelect,
    Translate,
    FormsModule,
    RouterLink,
    DatePipe,
    KnowledgeLinks,
    QuickTicket,
    EntityMark,
    BaseDrawer,
  ],
  templateUrl: './live-support.html',
  styleUrl: './live-support.css',
})
export class LiveSupportPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  readonly dispatch = input(false);
  readonly transcript = input(false);
  readonly ticketId = input<string>();
  readonly session = inject(Session);
  private readonly i18n = inject(I18n);
  private readonly http = inject(HttpClient);
  private readonly workspace = inject(WorkspaceService);
  private readonly notifications = inject(Notifications);
  private readonly destroy = inject(DestroyRef);
  readonly records = signal<Chat[]>([]);
  readonly selected = signal<number | null>(null);
  readonly detail = signal<ChatDetail | null>(null);
  readonly earlier = signal<Message[]>([]);
  readonly before = signal<number | null>(null);
  readonly categories = signal<{ id: number; name: string }[]>([]);
  readonly now = signal(Date.now());
  readonly tab = signal<'waiting' | 'mine'>('waiting');
  readonly query = signal('');
  readonly requesterHistory = signal<'active' | 'closed'>('active');
  private historyChosen = false;
  private linkedChatId: number | null = null;
  readonly botTopics = ['network', 'account', 'software', 'hardware', 'printer'];
  chooseHistory(state: 'active' | 'closed') {
    this.historyChosen = true;
    this.requesterHistory.set(state);
    const row = this.records().find((chat) => (chat.state === 'CLOSED') === (state === 'closed'));
    if (row) this.select(row.id);
    else this.resetSelection(null);
  }
  quickTopic(topic: string) {
    this.action('messages', { body: this.i18n.text('live_support_topic_' + topic) });
  }
  readonly waiting = computed(() =>
    this.records().filter((chat) => chat.state === 'WAITING_AGENT'),
  );
  readonly mine = computed(() => this.records().filter((chat) => chat.state !== 'WAITING_AGENT'));
  readonly filtered = computed(() => {
    if (!this.dispatch())
      return this.records().filter(
        (chat) => (chat.state === 'CLOSED') === (this.requesterHistory() === 'closed'),
      );
    const query = normalize(this.query().trim());
    const rows = this.tab() === 'waiting' ? this.waiting() : this.mine();
    return rows.filter((chat) => normalize(chat.requesterName).includes(query));
  });
  readonly context = signal<RequesterContext | null>(null);
  readonly typing = computed(() => Date.parse(this.detail()?.typingUntil ?? '') > this.now());
  readonly guidesOpen = signal(false);
  readonly names = new Map<number, string>();
  private readonly messages = viewChild<ElementRef<HTMLOListElement>>('messages');
  private scrollToLatest = false;
  private lastTypingAt = 0;
  private typingTimer?: ReturnType<typeof setTimeout>;
  readonly error = signal('');
  readonly busy = signal(false);
  readonly loading = signal(true);
  readonly ready = computed(() => this.session.mode() === 'mysql');
  readonly current = computed(
    () => this.detail()?.session ?? this.records().find((chat) => chat.id === this.selected()),
  );
  readonly path = computed(() =>
    this.transcript() ? base + '/tickets/' + this.ticketId() : base + '/' + this.selected(),
  );
  readonly ticketPath = computed(() =>
    this.dispatch() ? '/admin-management/tickets' : '/help-center/tickets',
  );
  readonly idleWarning = computed(() => {
    const chat = this.current();
    return !!chat && chat.state !== 'CLOSED' && Date.parse(chat.expiresAt) - this.now() <= 120000;
  });
  body = '';
  files: File[] = [];
  readonly initialQuestion = signal('');
  readonly title = signal('');
  readonly description = signal('');
  readonly draftLoading = signal(false);
  readonly draftReady = signal(false);
  categoryId = 0;
  unitId: number | null = null;
  assigneeId: number | null = null;
  readonly routing = signal<RoutingOptions | null>(null);
  readonly routingBusy = signal(false);
  get unitTechnicians() {
    return (this.routing()?.technicians ?? []).filter(
      (person) => !this.unitId || person.unitId === this.unitId,
    );
  }
  routingCategory(id: number) {
    this.categoryId = id;
    this.unitId = this.assigneeId = null;
    this.routing.set(null);
    this.routingBusy.set(false);
    if (!id || !this.session.can('ticket:assign')) return;
    this.routingBusy.set(true);
    const chat = this.selected();
    const isCurrent = () => this.categoryId === id && this.selected() === chat;
    this.workspace
      .routingOptions(id)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: ({ data }) => {
          if (isCurrent()) {
            this.routing.set(data);
            this.routingBusy.set(false);
          }
        },
        error: (error) => {
          if (isCurrent()) {
            this.error.set(errorKey(error));
            this.routingBusy.set(false);
          }
        },
      });
  }
  routingUnit(id: number | null) {
    this.unitId = id;
    if (!this.unitTechnicians.some((person) => person.id === this.assigneeId))
      this.assigneeId = null;
  }

  constructor() {
    afterEveryRender(() => {
      const list = this.messages()?.nativeElement;
      if (list && this.scrollToLatest) {
        list.scrollTop = list.scrollHeight;
        this.scrollToLatest = false;
      }
    });
    this.destroy.onDestroy(() => clearTimeout(this.typingTimer));
  }

  ngOnInit() {
    if (!this.ready()) {
      this.loading.set(false);
      return;
    }
    if (!this.dispatch())
      this.initialQuestion.set(
        this.route.snapshot.queryParamMap.get('q')?.trim().slice(0, 2000) ?? '',
      );
    if (this.dispatch()) {
      const id = Number(this.route.snapshot.queryParamMap.get('chat'));
      if (Number.isSafeInteger(id) && id > 0) {
        this.linkedChatId = id;
        this.selected.set(id);
      }
      this.http
        .get<ApiResponse<{ id: number; name: string }[]>>('/api/v1/knowledge/categories')
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe({
          next: ({ data }) => this.categories.set(data),
          error: (error) => this.error.set(errorKey(error)),
        });
    }
    timer(0, 1000)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe(() => this.now.set(Date.now()));
    merge(timer(0, 30000), fromEvent(document, 'visibilitychange'), this.notifications.liveSupportChanges)
      .pipe(
        filter(() => !document.hidden),
        auditTime(120),
        exhaustMap(() =>
          this.refresh().catch((error) => {
            this.error.set(errorKey(error));
            this.loading.set(false);
          }),
        ),
        catchError(() => of(undefined)),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe();
  }

  private async get<T>(path: string, page?: number) {
    return (
      await firstValueFrom(
        this.http.get<ApiResponse<T>>(path, {
          params: page ? { before: page } : {},
          context: new HttpContext().set(silentRequest, true),
        }),
      )
    ).data;
  }

  private async refresh() {
    if (!this.transcript()) {
      const records = await this.get<Chat[]>(base + (this.dispatch() ? '/queue' : ''));
      const firstLoad = this.loading() && this.records().length === 0;
      const linked = this.linkedChatId;
      if (linked && this.selected() === linked && !records.some(chat => chat.id === linked)) {
        const session = this.detail()?.session ?? (await this.get<ChatDetail>(base + '/' + linked)).session;
        if (this.selected() === linked) records.push(session);
      }
      this.records.set(records);
      const active = records.find((chat) => chat.id === this.selected());
      if (!active) {
        const tab = this.dispatch()
          ? this.tab() === 'waiting'
            ? this.waiting()
            : this.mine()
          : records.filter(
              (chat) => (chat.state === 'CLOSED') === (this.requesterHistory() === 'closed'),
            );
        const first = tab[0] ?? (this.dispatch() || !this.historyChosen ? records[0] : undefined);
        if (first) {
          if (this.dispatch()) this.tab.set(first.state === 'WAITING_AGENT' ? 'waiting' : 'mine');
          else this.requesterHistory.set(first.state === 'CLOSED' ? 'closed' : 'active');
        }
        this.resetSelection(first?.id ?? null);
      }
      const selected = this.selected();
      const current = records.find((chat) => chat.id === selected);
      if (this.dispatch() && selected && this.session.can('chat:view') && !this.context()) {
        try {
          const context = await this.get<RequesterContext>(base + '/' + selected + '/context');
          if (this.selected() === selected) this.context.set(context);
        } catch (error) {
          if (this.selected() === selected && current?.state !== 'WAITING_AGENT') throw error;
        }
      }
      if (
        !current ||
        this.selected() !== selected ||
        (this.dispatch() && !this.session.can('chat:view'))
      ) {
        this.loading.set(false);
        return;
      }
      if (this.dispatch() && firstLoad)
        this.tab.set(current.state === 'WAITING_AGENT' ? 'waiting' : 'mine');
    }
    const path = this.path();
    const detail = await this.get<ChatDetail>(path);
    if (this.path() !== path) return;
    const list = this.messages()?.nativeElement;
    const previousLast = this.detail()?.messages.at(-1)?.id;
    if (
      (!list || list.scrollHeight - list.scrollTop - list.clientHeight < 100) &&
      detail.messages.at(-1)?.id !== previousLast
    )
      this.scrollToLatest = true;
    if (this.earlier().length) {
      const firstLatest = detail.messages[0]?.id ?? 0;
      const displaced = (this.detail()?.messages ?? []).filter(
        (message) => message.id < firstLatest,
      );
      this.earlier.update((previous) => [...previous, ...displaced]);
    } else this.before.set(detail.before);
    if (
      !this.transcript() &&
      !this.dispatch() &&
      this.detail()?.session.state !== 'CLOSED' &&
      detail.session.state === 'CLOSED'
    )
      this.requesterHistory.set('closed');
    this.detail.set(detail);
    this.loading.set(false);
  }

  private resetSelection(id: number | null) {
    if (this.selected() === id) return;
    if (this.lastTypingAt) this.sendTyping(false);
    clearTimeout(this.typingTimer);
    this.lastTypingAt = 0;
    this.selected.set(id);
    this.detail.set(null);
    this.context.set(null);
    this.guidesOpen.set(false);
    this.earlier.set([]);
    this.before.set(null);
    this.body = '';
    this.files = [];
    this.title.set('');
    this.routingCategory(0);
  }

  setTab(tab: 'waiting' | 'mine') {
    this.tab.set(tab);
    const rows = tab === 'waiting' ? this.waiting() : this.mine();
    const first = rows[0];
    if (first && !rows.some((row) => row.id === this.selected())) this.select(first.id);
  }

  select(id: number) {
    this.resetSelection(id);
    this.loading.set(true);
    this.error.set('');
    void this.refresh().catch((error) => {
      this.error.set(errorKey(error));
      this.loading.set(false);
    });
  }

  updateBody(body: string) {
    this.body = body;
    if (this.current()?.state !== 'HUMAN' || !this.selected()) return;
    clearTimeout(this.typingTimer);
    if (!body.trim()) {
      if (this.lastTypingAt) this.sendTyping(false);
      return;
    }
    if (Date.now() - this.lastTypingAt > 2400) this.sendTyping(true);
    this.typingTimer = setTimeout(() => this.sendTyping(false), 2950);
  }

  private sendTyping(active: boolean) {
    if (!this.selected()) return;
    this.lastTypingAt = active ? Date.now() : 0;
    this.http
      .post(
        this.path() + '/typing',
        { active },
        {
          context: new HttpContext().set(silentRequest, true),
        },
      )
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({ error: () => {} });
  }

  async prepareConversion(drawer: HTMLDialogElement) {
    const chat = this.current();
    if (!chat || chat.state !== 'HUMAN' || chat.ticketId || this.draftLoading()) return;
    const path = this.path();
    this.error.set('');
    this.title.set('');
    this.description.set('');
    this.routingCategory(0);
    this.draftReady.set(false);
    this.draftLoading.set(true);
    drawer.showModal();
    try {
      const draft = await this.get<{ requesterName: string; title: string; description: string }>(path + '/conversion-draft');
      if (this.path() !== path || !drawer.open) return;
      this.title.set((draft.title || this.i18n.text('live_support_default_title', { name: draft.requesterName })).slice(0, 200));
      this.description.set(draft.description);
      this.draftReady.set(true);
    } catch (error) {
      if (this.path() === path && drawer.open) this.error.set(errorKey(error));
    } finally {
      this.draftLoading.set(false);
    }
  }

  convert(drawer: HTMLDialogElement) {
    if (!this.draftReady() || !this.title().trim() || !this.categoryId || this.routingBusy()) return;
    const path = this.path();
    void this.mutate(async () => {
      await firstValueFrom(this.http.post(path + '/convert', {
        title: this.title().trim(),
        description: this.description().trim(),
        categoryId: this.categoryId,
        unitId: this.unitId,
        assigneeId: this.assigneeId,
      }));
      drawer.close();
      this.scrollToLatest = true;
    });
  }

  insertGuide(article: Article) {
    const line = article.title + '\n' + articlePath(article);
    const next = [this.body.trimEnd(), line].filter(Boolean).join('\n\n');
    if (next.length > 2000) return;
    this.body = next;
    this.guidesOpen.set(false);
  }

  guideParts(body: string) {
    return body.split(/(\/help-center\/(?:knowledge|faq|guides)\/\d+(?:-[a-z0-9-]+)?)(?=\s|$)/g);
  }

  start() {
    void this.mutate(async () => {
      const { data } = await firstValueFrom(
        this.http.post<ApiResponse<{ id: number }>>(base, { language: this.i18n.language() }),
      );
      this.requesterHistory.set('active');
      this.resetSelection(data.id);
      if (this.initialQuestion()) {
        this.body = this.initialQuestion();
        this.initialQuestion.set('');
      }
    });
  }

  articleLink(message: Message) {
    return articlePath({
      id: Number(message.articleId),
      title: message.articleTitle ?? '',
      contentType: message.articleType ?? 'GUIDE',
    });
  }

  attachmentUrl(message: Message, file: Attachment) {
    return this.path() + '/messages/' + message.id + '/attachments/' + file.id;
  }

  dispatcherAvatar(chat: Chat) {
    return !this.transcript() && chat.dispatcherHasAvatar ? base + '/' + chat.id + '/avatar' : '';
  }

  addFiles(event: Event) {
    const picker = event.target as HTMLInputElement;
    const selected = [...this.files, ...Array.from(picker.files ?? [])];
    picker.value = '';
    this.error.set('');
    if (selected.length > 5 || selected.reduce((n, file) => n + file.size, 0) > 50_000_000) {
      this.error.set(selected.length > 5 ? 'api_ATTACHMENT_COUNT' : 'api_ATTACHMENT_SIZE');
      return;
    }
    this.files = selected;
  }

  onComposerKey(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229)
      return;
    event.preventDefault();
    this.sendMessage();
  }

  sendMessage() {
    const body = this.body.trim();
    if (!body && !this.files.length) return;
    if (!this.files.length) return this.action('messages', { body });
    const form = new FormData();
    form.append('ticket', JSON.stringify({ body }));
    for (const file of this.files) form.append('attachments', file, file.name);
    this.action('messages', form);
  }

  action(
    action:
      | 'handoff'
      | 'claim'
      | 'close'
      | 'messages'
      | 'rate'
      | 'resolve-bot'
      | 'quick-reply'
      | 'end',
    fields: object = {},
  ) {
    if (!this.selected()) return;
    const path = this.path();
    void this.mutate(async () => {
      await firstValueFrom(this.http.post(path + '/' + action, fields));
      if (action === 'messages' && this.path() === path) {
        this.body = '';
        this.files = [];
        clearTimeout(this.typingTimer);
        if (this.lastTypingAt) this.sendTyping(false);
        this.scrollToLatest = true;
      }
      if (action === 'claim' && this.path() === path) this.tab.set('mine');
      if ((action === 'resolve-bot' || action === 'end') && this.path() === path)
        this.requesterHistory.set('closed');
    });
  }

  older() {
    const before = this.before();
    if (!before || this.busy()) return;
    const path = this.path();
    void this.mutate(async () => {
      const page = await this.get<ChatDetail>(path, before);
      if (this.path() !== path) return;
      this.earlier.update((previous) => [...page.messages, ...previous]);
      this.before.set(page.before);
    }, false);
  }

  private async mutate(write: () => Promise<void>, refresh = true) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await write();
      if (refresh) await this.refresh();
    } catch (error) {
      this.error.set(errorKey(error));
    } finally {
      this.busy.set(false);
    }
  }
}
