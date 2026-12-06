import { DatePipe } from '@angular/common';
import { HttpClient, HttpContext, httpResource } from '@angular/common/http';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { auditTime, catchError, finalize, map, merge, of, switchMap, timer } from 'rxjs';
import { Session } from '../../core/auth/session';
import { ApiResponse } from '../../core/http/api-response';
import { silentRequest } from '../../core/http/network-progress';
import { errorKey, Translate } from '../../core/i18n/i18n';
import { BaseDrawer } from '../../shared/ui/base-drawer';
import { EntityMark } from '../../shared/ui/entity-mark';
import { WorkspaceService } from '../../shared/data/workspace.service';
import { ticketReference } from '../../shared/data/workspace-labels';
import { Attachment } from '../../shared/data/workspace.types';
import { QuickTicket } from '../workspace/quick-ticket';
import { Notifications } from './notifications';
import { canTeamChat } from './team-chat-access';

interface Contact {
  id: number;
  name: string;
  unread: boolean;
  online?: boolean;
  onlineCount?: number;
  hasAvatar?: boolean;
}
interface Message {
  id: number;
  body: string;
  senderName: string;
  senderId: number;
  createdAt: string;
  attachments: Attachment[];
}
type Channel = Contact & { kind: 'direct' | 'unit' };
interface TeamDirectory {
  people: Contact[];
  units: Contact[];
}
const teamChatUrl = '/api/v1/team-chat';
const codeAtEnd = /(?:^|\s)#([A-Za-z0-9][A-Za-z0-9_-]{0,39})$/;
const codeInMessage = /(^|\s)(#[A-Za-z0-9][A-Za-z0-9_-]{0,39})(?=$|[\s.,!?;:])/g;
const emptyDraft = () => ({ body: '', files: [] as File[] });
const fold = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ', 'd');

@Component({
  selector: 'app-team-chat',
  imports: [DatePipe, FormsModule, Translate, BaseDrawer, EntityMark, QuickTicket],
  templateUrl: './team-chat.html',
  styleUrl: './team-chat.css',
})
export class TeamChat {
  private readonly session = inject(Session);
  private readonly http = inject(HttpClient);
  private readonly workspace = inject(WorkspaceService);
  private readonly preview = viewChild<QuickTicket>('quickPreview');
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('drawer');
  private readonly scroll = viewChild<ElementRef<HTMLElement>>('messages');
  readonly formatError = errorKey;
  readonly emptyNames = new Map<number, string>();
  readonly emptyScope = {};
  readonly account = this.session.account;
  readonly reference = ticketReference;
  readonly allowed = computed(() => canTeamChat(this.session));
  readonly opened = signal(false);
  readonly selected = signal<Channel | null>(null);
  readonly query = signal('');
  readonly saving = signal(false);
  readonly error = signal('');
  readonly drafts = signal(new Map<string, ReturnType<typeof emptyDraft>>());
  readonly directory = httpResource<ApiResponse<TeamDirectory>>(() =>
    this.opened() && this.allowed()
      ? { url: teamChatUrl + '/directory', context: this.context() }
      : undefined,
  );
  readonly channels = computed(() => {
    const query = fold(this.query().trim());
    const contacts = this.directory.hasValue() ? this.directory.value().data : undefined;
    const matching = (items: Contact[] = []) =>
      items.filter((item) => !query || fold(item.name).includes(query));
    return { direct: matching(contacts?.people), unit: matching(contacts?.units) };
  });
  readonly channel = computed(() => {
    const selected = this.selected();
    if (!selected) return null;
    const data = this.directory.hasValue() ? this.directory.value().data : undefined;
    const contacts = selected.kind === 'direct' ? data?.people : data?.units;
    return { ...selected, ...contacts?.find((person) => person.id === selected.id) };
  });
  private readonly url = computed(() => {
    const channel = this.selected();
    return channel && this.opened() && this.allowed()
      ? teamChatUrl + '/' + channel.kind + '/' + channel.id
      : '';
  });
  readonly thread = httpResource<ApiResponse<Message[]>>(() => {
    const url = this.url();
    return url ? { url, context: this.context() } : undefined;
  });
  readonly draft = computed(() => this.drafts().get(this.url()) ?? emptyDraft());
  readonly code = computed(() => this.draft().body.match(codeAtEnd)?.[1] ?? '');
  private readonly matches = toSignal(
    toObservable(this.code).pipe(
      switchMap((code) => {
        if (!code || !this.session.can('ticket:list')) return of(null);
        return timer(220).pipe(
          switchMap(() => this.workspace.list('tickets', { search: '#' + code, pageSize: 4 })),
          map(({ data }) => ({ code, data })),
          catchError(() => of(null)),
        );
      }),
    ),
  );
  readonly suggestions = computed(() => {
    const result = this.matches();
    return result?.code === this.code() ? result.data : [];
  });
  private readonly seen = new Map<string, number>();
  private previousUrl = '';

  constructor() {
    merge(inject(Notifications).teamChanges, timer(30000, 30000))
      .pipe(auditTime(120), takeUntilDestroyed())
      .subscribe(() => {
        if (!this.opened()) return;
        this.thread.reload();
        this.directory.reload();
      });
    effect(() => {
      const url = this.url();
      const list = this.scroll()?.nativeElement;
      if (!url || !list || !this.thread.hasValue() || this.thread.isLoading()) return;
      const nearEnd =
        this.previousUrl !== url || list.scrollHeight - list.scrollTop - list.clientHeight < 100;
      this.previousUrl = url;
      if (nearEnd) requestAnimationFrame(() => (list.scrollTop = list.scrollHeight));
      this.markRead(url);
    });
  }

  private context() {
    return new HttpContext().set(silentRequest, true);
  }

  private markRead(url: string) {
    if (!this.thread.hasValue()) return;
    const latest = this.thread.value().data.at(-1)?.id;
    if (!latest || latest <= (this.seen.get(url) ?? 0)) return;
    this.seen.set(url, latest);
    this.http
      .put(url + '/read', { messageId: latest }, { context: this.context() })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => {
          if (this.opened()) this.directory.reload();
        },
        error: () => {
          if (this.seen.get(url) === latest) this.seen.delete(url);
        },
      });
  }

  private readonly destroy = inject(DestroyRef);
  readonly dirty = () =>
    [...this.drafts().values()].some((draft) => draft.body.trim() || draft.files.length);

  choose(contact: Contact, kind: Channel['kind']) {
    this.selected.set({ ...contact, kind });
    this.error.set('');
  }

  reset() {
    this.opened.set(false);
    this.selected.set(null);
    this.query.set('');
    this.drafts.set(new Map());
    this.error.set('');
    this.previousUrl = '';
  }

  avatar(person: Contact) {
    return person.hasAvatar ? teamChatUrl + '/avatar/' + person.id : '';
  }

  senderAvatar(id: number) {
    const contact = (
      this.directory.hasValue() ? this.directory.value().data : undefined
    )?.people.find((person) => person.id === id);
    return contact ? this.avatar(contact) : '';
  }

  attachmentUrl(message: Message, file: Attachment) {
    return this.url() + '/messages/' + message.id + '/attachments/' + file.id;
  }

  parts(body: string) {
    const parts: { text: string; tag?: string }[] = [];
    let offset = 0;
    for (const match of body.matchAll(codeInMessage)) {
      const index = match.index + match[1].length;
      parts.push({ text: body.slice(offset, index) }, { text: match[2], tag: match[2] });
      offset = index + match[2].length;
    }
    parts.push({ text: body.slice(offset) });
    return parts;
  }

  showTicket(code: string) {
    this.error.set('');
    this.workspace
      .list('tickets', { ticketCode: code.slice(1), pageSize: 1 })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: ({ data }) => {
          if (!this.opened()) return;
          const exact = data.find(
            (row) => String(row['code']).toUpperCase() === code.slice(1).toUpperCase(),
          );
          if (exact) this.preview()?.open(exact.id);
          else this.error.set('team_ticket_unavailable');
        },
        error: (error) => this.error.set(errorKey(error)),
      });
  }

  setBody(body: string) {
    this.updateDraft({ ...this.draft(), body });
  }

  addTag(code: string) {
    this.setBody(
      this.draft().body.replace(
        codeAtEnd,
        (match) => match.slice(0, match.indexOf('#')) + '#' + code + ' ',
      ),
    );
  }

  attach(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = [...this.draft().files, ...Array.from(input.files ?? [])];
    input.value = '';
    this.error.set('');
    if (files.length > 5 || files.reduce((total, file) => total + file.size, 0) > 50_000_000) {
      this.error.set(files.length > 5 ? 'api_ATTACHMENT_COUNT' : 'api_ATTACHMENT_SIZE');
      return;
    }
    this.updateDraft({ ...this.draft(), files });
  }

  removeFile(index: number) {
    this.updateDraft({ ...this.draft(), files: this.draft().files.filter((_, i) => i !== index) });
  }

  private updateDraft(draft: ReturnType<typeof emptyDraft>) {
    this.drafts.update((current) => new Map(current).set(this.url(), draft));
  }

  onKey(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    this.send();
  }

  send() {
    const url = this.url();
    const { files, body: text } = this.draft();
    const body = text.trim();
    if (!url || (!body && !files.length) || this.saving()) return;
    let payload: { body: string } | FormData = { body };
    if (files.length) {
      payload = new FormData();
      payload.append('ticket', JSON.stringify({ body }));
      for (const file of files) payload.append('attachments', file, file.name);
    }
    this.saving.set(true);
    this.error.set('');
    this.http
      .post(url, payload, { context: this.context() })
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe({
        next: () => {
          this.drafts.update((drafts) => {
            const next = new Map(drafts);
            next.delete(url);
            return next;
          });
          if (this.url() !== url) return;
          const dialog = this.dialog()?.nativeElement;
          if (dialog?.dataset['closeAfterSave'] === 'true' && !this.dirty()) dialog.close();
          else this.thread.reload();
        },
        error: (error) => {
          if (this.url() === url) this.error.set(errorKey(error));
        },
      });
  }
}
