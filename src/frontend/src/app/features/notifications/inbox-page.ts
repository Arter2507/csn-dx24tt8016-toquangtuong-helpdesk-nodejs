import { DatePipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Translate } from '../../core/i18n/i18n';
import { Session } from '../../core/auth/session';
import { Loading } from '../../shared/ui/loading';
import { Notifications } from './notifications';

@Component({
  imports: [DatePipe, RouterLink, Translate, Loading],
  templateUrl: './inbox-page.html',
})
export class InboxPage implements OnInit {
  readonly session = inject(Session);
  readonly inbox = inject(Notifications);
  readonly unreadOnly = signal(false);
  readonly shown = computed(() => (this.unreadOnly() ? this.inbox.unread() : this.inbox.updates()));

  ngOnInit() {
    this.inbox.refresh();
  }
}
