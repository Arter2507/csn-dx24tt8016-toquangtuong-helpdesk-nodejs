import { NgTemplateOutlet } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Translate, I18n } from '../core/i18n/i18n';
import { Component, computed, effect, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Session } from '../core/auth/session';
import { BackupScheduler } from '../features/backups/backup-scheduler';
import { Preferences } from '../core/preferences/preferences';
import { TeamChat } from '../features/notifications/team-chat';
import { NotificationBell } from '../features/notifications/notification-bell';
import { Notifications } from '../features/notifications/notifications';
import { NetworkProgress } from '../core/http/network-progress';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ApiResponse } from '../core/http/api-response';
import { memberRoleLabel } from '../shared/data/iam';

@Component({
  selector: 'app-root',
  imports: [
    Translate,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    NotificationBell,
    TeamChat,
    NgTemplateOutlet,
  ],
  templateUrl: './shell.html',
})
export class Shell {
  private readonly content = viewChild<ElementRef<HTMLElement>>('content');
  readonly mobileToggle = viewChild<ElementRef<HTMLButtonElement>>('mobileMenu');
  private readonly router = inject(Router);
  readonly menuOpen = signal(false);
  readonly collapsed = signal(localStorage.getItem('helpdesk.sidebar') === 'collapsed');
  readonly preferences = inject(Preferences);
  readonly session = inject(Session);
  readonly portal = signal<'help' | 'management' | null>(null);
  readonly portalBase = computed(() =>
    this.portal() === 'help' ? '/help-center' : '/admin-management',
  );
  readonly staffAccess = computed(() => this.session.home.startsWith('/admin-management'));
  readonly accountName = computed(
    () => this.session.account()?.fullName ?? this.i18n.text('demo_workspace'),
  );
  readonly accountPosition = computed(() => {
    const account = this.session.account();
    if (!account?.role) return '';
    if (account.accessRoleName) return account.accessRoleName;
    if (account.role === 'OWNER' || account.role === 'ADMIN')
      return this.i18n.text('administration');
    if (account.role === 'USER' && account.position?.trim()) return account.position;
    return this.i18n.text(memberRoleLabel(account.role));
  });
  readonly initials = computed(() => {
    const name = this.session.account()?.fullName.trim();
    if (!name) return 'HT';
    const [first, ...rest] = name.split(/\s+/);
    const last = rest.at(-1);
    return (last ? first.charAt(0) + last.charAt(0) : first.slice(0, 2)).toUpperCase();
  });
  readonly avatarUrl = computed(() => {
    const account = this.session.account();
    return account?.hasAvatar
      ? `/api/v1/profile/avatar?user=${account.id}&revision=${this.session.avatarRevision()}`
      : '';
  });
  readonly failedAvatar = signal('');
  readonly workspaceVisible = computed(
    () =>
      this.portal() === 'management' &&
      (this.session.mode() === 'demo' || !!this.session.account()?.organizationId),
  );
  readonly signOutError = signal(false);
  readonly i18n = inject(I18n);
  readonly progress = inject(NetworkProgress);
  readonly navigating = this.router.currentNavigation;
  private readonly inbox = inject(Notifications);
  private readonly title = inject(Title);
  private readonly pageLabel = signal('overview');
  readonly accountParams = signal<{ account: number } | null>(null);
  readonly groups = [
    {
      label: 'workspace',
      links: [
        { path: '/admin-management', label: 'overview', icon: 'bi-grid-1x2' },
        {
          path: '/admin-management/tickets',
          label: 'support_requests',
          icon: 'bi-ticket-perforated',
        },
        { path: '/admin-management/tasks', label: 'agent_desk', icon: 'bi-kanban' },
        { path: '/admin-management/live-support', label: 'live_support', icon: 'bi-chat-dots' },
        { path: '/admin-management/knowledge', label: 'knowledge', icon: 'bi-book' },
        { path: '/admin-management/notifications', label: 'notifications', icon: 'bi-bell' },
      ],
    },
    {
      label: 'administration',
      links: [
        { path: '/admin-management/categories', label: 'categories', icon: 'bi-tags' },
        { path: '/admin-management/reports', label: 'reports', icon: 'bi-bar-chart' },
        { path: '/admin-management/backup', label: 'backups_2', icon: 'bi-database' },
        { path: '/admin-management/settings', label: 'settings', icon: 'bi-gear' },
      ],
    },
  ];

  readonly visibleGroups = computed(() =>
    this.groups.flatMap((group) => {
      const links = group.links.filter(({ path }) => this.visibleLink(path));
      return links.length ? [{ ...group, links }] : [];
    }),
  );

  readonly directoryChild = signal(false);
  readonly crumbs = signal<{ label: string; path?: string }[]>([]);
  private readonly currentPath = signal('');
  readonly searchOpen = signal(false);
  private readonly searchQuery = signal('');
  private readonly searchTerm = signal('');
  private readonly ticketHints = httpResource<
    ApiResponse<{ id: number; code: string; title: string }[]>
  >(() =>
    this.workspaceVisible() && this.searchOpen() && this.searchTerm()
      ? { url: '/api/v1/tickets', params: { search: this.searchTerm(), pageSize: 5 } }
      : undefined,
  );
  readonly suggestions = computed(() =>
    this.searchTerm() === this.searchQuery() && this.ticketHints.hasValue()
      ? this.ticketHints.value().data
      : [],
  );

  constructor() {
    inject(BackupScheduler);
    effect((onCleanup) => {
      const query = this.searchQuery();
      const timer = setTimeout(() => this.searchTerm.set(query.length >= 2 ? query : ''), 220);
      onCleanup(() => clearTimeout(timer));
    });
    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (!(event instanceof NavigationEnd)) return;
      this.searchOpen.set(false);
      const path = event.urlAfterRedirects.split(/[?#]/)[0];
      const route = this.router.routerState.snapshot.root.firstChild;
      const portal = route?.data['portal'];
      this.portal.set(portal === 'help' || portal === 'management' ? portal : null);
      const base = portal === 'help' ? '/help-center' : '/admin-management';
      if (path !== this.currentPath()) {
        this.currentPath.set(path);
        this.content()?.nativeElement.scrollTo(0, 0);
        if (window.matchMedia('(max-width: 767px)').matches) window.scrollTo(0, 0);
      }
      const section = route?.url[1]?.path;
      const directory =
        portal === 'management' &&
        this.visibleLink(base + '/categories') &&
        (section === 'users' || path.startsWith('/admin-management/categories/'));
      this.directoryChild.set(directory);
      const account = Number(
        route?.queryParamMap.get('account') ??
          route?.queryParamMap.get('requesterId') ??
          route?.queryParamMap.get('assigneeId') ??
          (route?.data['role'] === 'technician' ? 2 : 0),
      );
      this.accountParams.set(account > 0 ? { account } : null);
      this.inbox.demoScope.set(account > 0 ? account : null);
      const mode = route?.data['mode'];
      const rootLabel = portal === 'help' ? 'help_center' : 'overview';
      const ticketLabel = portal === 'help' ? 'my_support_requests' : 'support_requests';
      const sectionLabel =
        section === 'tickets'
          ? ticketLabel
          : this.groups
              .flatMap((group) => group.links)
              .find((link) => link.path === base + '/' + section)?.label;
      let current = route?.data['crumb'] ?? sectionLabel ?? route?.data['title'] ?? rootLabel;
      if (mode === 'create')
        current =
          section === 'tickets'
            ? 'new_request'
            : section === 'users'
              ? 'add_member'
              : 'add_category';
      if (mode === 'edit') current = 'edit_2';
      if (mode === 'view') current = 'details';
      this.pageLabel.set(current);
      this.crumbs.set(
        path === base
          ? [{ label: rootLabel }]
          : [
              { label: rootLabel, path: base },
              ...(directory ? [{ label: 'categories', path: base + '/categories' }] : []),
              ...(section === 'tickets' && mode && mode !== 'list'
                ? [{ label: ticketLabel, path: base + '/tickets' }]
                : []),
              ...(section === 'users' && mode && mode !== 'list'
                ? [{ label: 'members', path: base + '/users' }]
                : []),
              ...(directory && section === 'categories' && (mode === 'create' || mode === 'edit')
                ? [{ label: 'ticket_types', path: base + '/categories/ticket-types' }]
                : []),
              { label: current },
            ],
      );
    });
    effect(() =>
      this.title.setTitle(
        this.i18n.text('browser_title', { page: this.i18n.text(this.pageLabel()) }),
      ),
    );
    effect(() =>
      localStorage.setItem('helpdesk.sidebar', this.collapsed() ? 'collapsed' : 'expanded'),
    );
  }

  signOut() {
    this.signOutError.set(false);
    this.session.logout().subscribe({ error: () => this.signOutError.set(true) });
  }

  visibleLink(path: string) {
    const access = {
      '/admin-management/categories': [
        'member:list',
        'department:list',
        'category:manage',
        'roles:manage',
        'settings:numbering',
      ],
      '/admin-management/tickets': ['ticket:list'],
      '/admin-management/live-support': ['chat:queue'],
      '/admin-management/reports': ['report:list'],
    }[path];
    if (access) return this.session.can(...access);
    if (path === '/admin-management' && this.session.account()?.accessRoleId) return false;
    if (path === '/admin-management/backup') return this.session.allows('ADMIN');
    if (path === '/admin-management/tasks')
      return this.staffAccess() && this.session.can('task:list', 'ticket:assign');
    if (path === '/admin-management/knowledge')
      return this.session.mode() === 'mysql' && !this.session.hasRole('DISPATCHER');
    return true;
  }

  activeLink(link: string) {
    const path = this.currentPath();
    return path === link || (link !== '/admin-management' && path.startsWith(link + '/'));
  }

  search(value: string) {
    this.searchOpen.set(false);
    this.menuOpen.set(false);
    const route = this.router.routerState.snapshot.root.firstChild;
    const queryParams: Record<string, string | number | null> = { q: value.trim() || null };
    if (route?.data['role'] === 'technician')
      queryParams['assigneeId'] = this.session.account()?.id ?? 2;
    if (route?.data['role'] === 'user')
      queryParams['requesterId'] =
        this.session.account()?.id ?? (route.queryParamMap.get('account') === '2' ? 2 : 1);
    for (const key of ['assigneeId', 'requesterId']) {
      if (route?.queryParamMap.has(key)) queryParams[key] = route.queryParamMap.get(key);
    }
    void this.router.navigate(['/admin-management/tickets'], { queryParams });
  }

  suggestTickets(value: string) {
    this.searchQuery.set(value.trim());
    this.searchOpen.set(true);
  }

  hideSuggestions(event: FocusEvent) {
    if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) {
      this.searchOpen.set(false);
    }
  }
}
