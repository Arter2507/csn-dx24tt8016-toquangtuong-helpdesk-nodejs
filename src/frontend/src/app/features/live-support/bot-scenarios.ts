import { TableToolbar } from '../../shared/ui/work-surfaces';
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Session } from '../../core/auth/session';
import { ApiResponse } from '../../core/http/api-response';
import { I18n, Translate, errorKey } from '../../core/i18n/i18n';
import { BaseDrawer } from '../../shared/ui/base-drawer';
import { ConfirmDialogs } from '../../shared/ui/confirm-modal';
import { CustomSelect } from '../../shared/ui/custom-select';
import { articlePath, Article, KnowledgeService } from '../knowledge/knowledge.service';
import { DataTable } from '../../shared/ui/data-table';
import { ArticleEditor } from '../knowledge/article-editor';
import { ArticleContent } from '../knowledge/article-content';
import { ArticleSelect } from '../knowledge/article-select';
import { KeywordField } from '../knowledge/keyword-field';

type State = 'ACTIVE' | 'DISABLED' | 'PROPOSED';
interface QuickReply {
  label: string;
  action: 'REPLY' | 'HANDOFF' | 'RESOLVE';
  body: string;
}
interface Draft {
  name: string;
  categoryId: number | null;
  keywords: string[];
  response: string;
  responseEn: string;
  articleId: number | null;
  quickReplies: QuickReply[];
}
interface Scenario extends Draft {
  id: number;
  category: string | null;
  articleTitle: string | null;
  hits: number;
  state: State;
  authorId: number | null;
  version: number;
}
interface Simulation {
  answer: { text: string; articleId: number | null; quickReplies: QuickReply[] } | null;
  activeMatch: string | null;
}
const url = '/api/v1/bot-scenarios';
const empty = (): Draft => ({
  name: '',
  categoryId: null,
  keywords: [],
  response: '',
  responseEn: '',
  articleId: null,
  quickReplies: [],
});

@Component({
  imports: [
    TableToolbar,
    Translate,
    FormsModule,
    BaseDrawer,
    CustomSelect,
    DataTable,
    ArticleEditor,
    ArticleContent,
    ArticleSelect,
    KeywordField,
    RouterLink,
  ],
  templateUrl: './bot-scenarios.html',
  styleUrl: './bot-scenarios.css',
})
export class BotScenarios {
  private readonly http = inject(HttpClient);
  private readonly knowledge = inject(KnowledgeService);
  private readonly session = inject(Session);
  private readonly i18n = inject(I18n);
  private readonly confirm = inject(ConfirmDialogs);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('drawer');
  readonly manager = computed(() => this.session.can('scenario:manage'));
  readonly writer = computed(() => this.session.can('scenario:write'));
  readonly data = httpResource<ApiResponse<Scenario[]>>(() => url);
  readonly categories = httpResource<ApiResponse<{ id: number; name: string }[]>>(
    () => '/api/v1/knowledge/categories',
  );
  readonly formatError = errorKey;
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly selected = signal<Scenario | null>(null);
  readonly editing = signal(false);
  readonly simulation = signal<Simulation | null>(null);
  readonly previewMessages = signal<
    { side: 'user' | 'bot'; text: string; key?: boolean; article?: Article | null }[]
  >([]);
  readonly articlePath = articlePath;
  readonly editor = viewChild(ArticleEditor);
  responseDraft = { body: '', images: [] };
  dragged: QuickReply | null = null;
  readonly search = signal('');
  draft = empty();
  sample = '';
  baseline = '';
  sourceId: number | null = null;
  readonly dirty = () => this.editing() && JSON.stringify(this.draft) !== this.baseline;
  readonly rows = computed(() => {
    const query = this.search().toLocaleLowerCase().trim();
    return this.data.hasValue()
      ? this.data
          .value()
          .data.filter(
            (item) =>
              !query ||
              [item.name, item.category, ...item.keywords].some((value) =>
                value?.toLocaleLowerCase().includes(query),
              ),
          )
      : [];
  });

  open(row: Scenario | null, edit = false) {
    this.selected.set(row);
    this.sourceId = row && !this.manager() && row.state !== 'PROPOSED' && edit ? row.id : null;
    this.editing.set(edit);
    this.error.set('');
    this.simulation.set(null);
    this.sample = '';
    this.previewMessages.set([]);
    this.draft = row
      ? {
          name: row.name,
          categoryId: row.categoryId,
          keywords: [...row.keywords],
          response: row.response,
          responseEn: row.responseEn ?? '',
          articleId: row.articleId,
          quickReplies: structuredClone(row.quickReplies),
        }
      : empty();
    this.responseDraft = { body: this.draft.response, images: [] };
    this.baseline = JSON.stringify(this.draft);
    if (!this.dialog().nativeElement.open) this.dialog().nativeElement.showModal();
  }
  canEdit(row: Scenario) {
    return (
      this.writer() &&
      (this.manager() || row.state !== 'PROPOSED' || row.authorId === this.session.account()?.id)
    );
  }
  openById(id: number) {
    const row = this.rows().find((item) => item.id === id);
    if (row) this.open(row);
  }
  initialArticle() {
    const item = this.selected();
    return item?.articleId && item.articleTitle
      ? { id: item.articleId, title: item.articleTitle }
      : null;
  }
  addReply() {
    if (this.draft.quickReplies.length < 4)
      this.draft.quickReplies.push({ label: '', action: 'REPLY', body: '' });
  }
  reorderReply(from: number, to: number) {
    const replies = this.draft.quickReplies;
    if (from < 0 || to < 0 || from === to || to >= replies.length) return;
    const [reply] = replies.splice(from, 1);
    replies.splice(to, 0, reply);
  }
  startReplyDrag(event: DragEvent, reply: QuickReply) {
    this.dragged = reply;
    event.dataTransfer?.setData('text/plain', reply.label);
  }
  dropReply(event: DragEvent, to: number) {
    event.preventDefault();
    const from = this.dragged ? this.draft.quickReplies.indexOf(this.dragged) : -1;
    this.reorderReply(from, to);
    this.dragged = null;
  }
  sendOnEnter(event: Event) {
    if (!(event instanceof KeyboardEvent) || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    void this.simulate();
  }
  playReply(reply: QuickReply) {
    if (!this.simulation()?.answer?.quickReplies.includes(reply)) return;
    this.previewMessages.update((items) => [
      ...items,
      { side: 'user', text: reply.label },
      {
        side: 'bot',
        text: reply.action === 'REPLY' ? reply.body : 'scenario_preview_' + reply.action,
        key: reply.action !== 'REPLY',
      },
    ]);
    this.simulation.set(null);
  }
  valid() {
    return (
      this.draft.name.trim() &&
      this.draft.response.trim() &&
      this.draft.response.length <= 2000 &&
      (!this.editing() || this.editor()?.ready()) &&
      this.draft.keywords.length > 0 &&
      this.draft.quickReplies.every(
        (reply) => reply.label.trim() && (reply.action !== 'REPLY' || reply.body.trim()),
      )
    );
  }
  async simulate() {
    if (this.busy() || !this.valid() || !this.sample.trim()) return;
    const sample = this.sample.trim();
    await this.run(async () => {
      const { data } = await firstValueFrom(
        this.http.post<ApiResponse<Simulation>>(url + '/simulate', {
          scenario: this.draft,
          sample,
          language: this.i18n.language(),
        }),
      );
      const id = data.answer?.articleId;
      const linked = id
        ? await firstValueFrom(this.knowledge.find(String(id), true))
            .then((res) => res.data)
            .catch(() => null)
        : null;
      if (!this.dialog().nativeElement.open) return;
      this.simulation.set(data);
      this.previewMessages.update((items) => [
        ...items,
        { side: 'user', text: sample },
        {
          side: 'bot',
          text: data.answer?.text || 'scenario_no_match',
          key: !data.answer,
          article: linked,
        },
      ]);
      if (this.sample.trim() === sample) this.sample = '';
    });
  }
  async save() {
    if (!this.writer() || !this.valid()) return;
    const row = this.selected();
    await this.run(async () => {
      if (row && !this.sourceId)
        await firstValueFrom(
          this.http.put(url + '/' + row.id, { ...this.draft, version: row.version }),
        );
      else
        await firstValueFrom(
          this.http.post(url, {
            ...this.draft,
            sourceId: this.sourceId,
            ...(this.sourceId && row ? { sourceVersion: row.version } : {}),
          }),
        );
      this.notice.set(!this.manager() ? 'scenario_proposal_saved' : 'scenario_saved');
      this.editing.set(false);
      this.dialog().nativeElement.close();
      this.data.reload();
    });
  }
  async state(row: Scenario, state: State | 'ARCHIVED') {
    if (!this.manager() || this.busy()) return;
    if (
      state === 'ARCHIVED' &&
      !(await this.confirm.ask({
        title: 'delete_action',
        message: 'scenario_confirm_archive',
        danger: true,
        accept: 'delete_action',
      }))
    )
      return;
    await this.run(async () => {
      await firstValueFrom(
        this.http.patch(url + '/' + row.id + '/state', { state, version: row.version }),
      );
      this.notice.set('scenario_saved');
      if (this.dialog().nativeElement.open) this.dialog().nativeElement.close();
      this.data.reload();
    });
  }
  private async run(action: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      await action();
    } catch (error) {
      this.error.set(errorKey(error));
    } finally {
      this.busy.set(false);
    }
  }
}
