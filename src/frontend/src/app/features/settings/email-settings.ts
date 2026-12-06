import { PasswordField } from '../../shared/ui/password-field';
import { TableToolbar } from '../../shared/ui/work-surfaces';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import type { ApiResponse } from '../../core/http/api-response';
import { Translate, errorKey } from '../../core/i18n/i18n';
import { CustomSelect } from '../../shared/ui/custom-select';
import { SettingsNav } from './settings-nav';
import { BaseDrawer } from '../../shared/ui/base-drawer';
import { DataTable } from '../../shared/ui/data-table';

type Provider = 'GMAIL' | 'MICROSOFT' | 'SES' | 'CUSTOM';
type Security = 'NONE' | 'TLS' | 'STARTTLS';
type Tab = 'server' | 'rules' | 'logs';
interface Settings {
  provider: Provider;
  host: string;
  port: number;
  secureType: Security;
  username: string;
  fromEmail: string;
  fromName: string;
}
interface SavedSettings extends Settings {
  source: 'DATABASE' | 'ENV';
  hasPassword: boolean;
  verifiedAt: string | null;
}
interface Rule { event: string; enabled: boolean; subject: string; body: string }
interface Log { id: number; event: string; recipient: string; subject: string; status: string; error: string | null; sentAt: string }

const presets: Record<Provider, [string, number, Security]> = {
  GMAIL: ['smtp.gmail.com', 465, 'TLS'],
  MICROSOFT: ['smtp.office365.com', 587, 'STARTTLS'],
  SES: ['email-smtp.us-east-1.amazonaws.com', 587, 'STARTTLS'],
  CUSTOM: ['', 587, 'STARTTLS'],
};
const blank: Settings = { provider:'CUSTOM',host:'',port:587,secureType:'STARTTLS',username:'',fromEmail:'',fromName:'' };

@Component({
  imports: [PasswordField, TableToolbar, DatePipe, NgTemplateOutlet, FormsModule, Translate, CustomSelect, DataTable, BaseDrawer, SettingsNav],
  templateUrl: './email-settings.html',
  styleUrl: './email-settings.css',
})
export class EmailSettings {
  private readonly http = inject(HttpClient);
  private readonly url = '/api/v1/settings/email';
  readonly tabs: Tab[] = ['server','rules','logs'];
  readonly providers = Object.keys(presets) as Provider[];
  readonly security: Security[] = ['NONE','TLS','STARTTLS'];
  readonly tab = signal<Tab>('server');
  readonly settings = signal<SavedSettings | null>(null);
  readonly rules = signal<Rule[]>([]);
  readonly log = signal<{rows: Log[]; total: number}>({rows:[],total:0});
  readonly page = signal(1);
  readonly preview = signal<Rule | null>(null);
  readonly busy = signal(false);
  readonly editing = signal(false);
  readonly serverForm = viewChild<ElementRef<HTMLDialogElement>>('serverForm');
  readonly removing = signal(false);
  readonly notice = signal('');
  readonly error = signal('');
  readonly reason = signal('');
  draft = { ...blank, password:'' };
  recipient = '';

  constructor() { void this.load(); }

  async run(action: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.notice.set('');
    this.error.set('');
    this.reason.set('');
    try {
      await action();
    } catch (error) {
      this.error.set(errorKey(error));
      if (error instanceof HttpErrorResponse && error.error?.error?.code === 'SMTP_CONNECTION_FAILED') {
        this.reason.set(error.error.error.message);
      }
    } finally {
      this.busy.set(false);
    }
  }

  private async fetchTab() {
    if (this.tab() === 'server') {
      this.settings.set((await firstValueFrom(this.http.get<ApiResponse<SavedSettings | null>>(this.url))).data);
    } else if (this.tab() === 'rules') {
      this.rules.set((await firstValueFrom(this.http.get<ApiResponse<Rule[]>>(this.url + '/rules'))).data);
    } else {
      this.log.set((await firstValueFrom(this.http.get<ApiResponse<{ rows: Log[]; total: number }>>(
        this.url + '/logs', { params:{ page:this.page() } },
      ))).data);
    }
  }

  load() { return this.run(() => this.fetchTab()); }

  select(tab: Tab) {
    this.tab.set(tab);
    this.preview.set(null);
    void this.load();
  }

  edit() {
    const source = this.settings() ?? blank;
    const { provider, host, port, secureType, username, fromEmail, fromName } = source;
    this.draft = { provider, host, port, secureType, username, fromEmail, fromName, password:'' };
    this.editing.set(true);
    this.serverForm()?.nativeElement.showModal();
  }

  closeEditor() {
    this.draft.password = '';
    this.editing.set(false);
    this.serverForm()?.nativeElement.close();
  }

  provider(value: Provider) {
    const [host,port,secureType] = presets[value];
    Object.assign(this.draft,{ provider:value,host,port,secureType });
  }

  save() {
    return this.run(async () => {
      await firstValueFrom(this.http.put<void>(this.url,this.draft));
      this.closeEditor();
      await this.fetchTab();
      this.notice.set('smtp_saved');
    });
  }

  remove() {
    return this.run(async () => {
      await firstValueFrom(this.http.delete<void>(this.url));
      this.removing.set(false);
      await this.fetchTab();
      this.notice.set('smtp_removed');
    });
  }

  test(action:'verify'|'test') {
    return this.run(async () => {
      await firstValueFrom(this.http.post<void>(this.url + '/' + action,{
        ...(this.editing() ? {settings:this.draft} : {}),
        ...(action === 'test' ? {recipient:this.recipient.trim()} : {}),
      }));
      if (!this.editing()) await this.fetchTab();
      this.notice.set(action === 'verify' ? 'smtp_verified' : 'smtp_test_sent');
    });
  }

  toggle(rule:Rule, enabled:boolean) {
    return this.run(async () => {
      try {
        await firstValueFrom(this.http.put<void>(this.url + '/rules/' + rule.event,{enabled}));
      } finally {
        await this.fetchTab();
      }
    });
  }

  turnPage(delta:number) {
    this.page.update(page => page + delta);
    void this.load();
  }
}
