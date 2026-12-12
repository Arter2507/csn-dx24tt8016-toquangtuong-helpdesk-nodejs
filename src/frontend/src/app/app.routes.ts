import { inject } from '@angular/core';
import { CanActivateFn, RedirectFunction, Route, Router, Routes } from '@angular/router';
import { requireSession, Session } from './core/auth/session';
import { loadVocabulary } from './core/i18n/i18n';

const loadWorkspace = () =>
  import('./features/workspace/workspace').then((module) => module.Workspace);
const loadCategories = () =>
  import('./features/categories/categories-page').then((module) => module.CategoriesPage);
const loadMembers = () =>
  import('./features/organization/members').then((module) => module.MembersPage);
const loadOnboarding = () =>
  import('./features/auth/onboarding').then((module) => module.Onboarding);
const loadLiveSupport = () =>
  import('./features/live-support/live-support').then((module) => module.LiveSupportPage);

const roleHome = (role: string) => async () => {
  const session = inject(Session);
  await session.initialize().catch(() => undefined);
  return !session.account()?.accessRoleId && session.hasRole(role);
};

const transcript: Route = {
  path: 'tickets/:ticketId/transcript',
  loadComponent: loadLiveSupport,
  data: { crumb: 'live_support_transcript', transcript: true },
};

const managementPages: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canMatch: [roleHome('DISPATCHER')],
    data: { access: 'DISPATCHER', crumb: 'overview' },
    loadComponent: () =>
      import('./features/overview/dispatcher-home').then((module) => module.DispatcherHome),
  },
  {
    path: '',
    pathMatch: 'full',
    canMatch: [roleHome('TECHNICIAN')],
    data: { access: 'TECHNICIAN', role: 'technician', crumb: 'overview' },
    loadComponent: () =>
      import('./features/overview/role-dashboard').then((module) => module.RoleDashboard),
  },
  {
    path: '',
    pathMatch: 'full',
    data: { access: 'ADMIN' },
    loadComponent: () =>
      import('./features/overview/admin-dashboard').then((module) => module.AdminDashboard),
  },
  {
    path: 'dashboard/technician',
    loadComponent: () =>
      import('./features/overview/role-dashboard').then((module) => module.RoleDashboard),
    data: { role: 'technician', access: 'TECHNICIAN', crumb: 'overview' },
  },
  {
    path: 'live-support',
    loadComponent: loadLiveSupport,
    data: { permission: ['chat:queue'], crumb: 'live_support', dispatch: true },
  },
  transcript,
  {
    path: 'tickets/folders',
    redirectTo: ({ queryParams }) => {
      const { category, year, ...params } = queryParams;
      return inject(Router).createUrlTree(['/admin-management/tickets'], {
        queryParams: {
          ...params,
          view: 'folders',
          catalogCategoryId: params['catalogCategoryId'] ?? category,
          createdYear: params['createdYear'] ?? year,
        },
      });
    },
  },
  {
    path: 'tickets/:id/view',
    loadComponent: loadWorkspace,
    data: { resource: 'tickets', mode: 'view', permission: ['ticket:view'] },
  },
  ...(['tickets'] as const).flatMap((resource) => [
    {
      path: resource,
      loadComponent: loadWorkspace,
      data: { resource, mode: 'list', permission: ['ticket:list'] },
    },
    {
      path: resource + '/new',
      loadComponent: loadWorkspace,
      data: { resource, mode: 'create', permission: ['ticket:create'] },
    },
    {
      path: resource + '/:id/edit',
      redirectTo: '/admin-management/tickets/:id/view',
      data: { resource, mode: 'edit' },
    },
  ]),
  ...[
    { path: 'users', mode: 'list' },
    { path: 'users/new', mode: 'create' },
    { path: 'users/:id/edit', mode: 'edit' },
  ].map(({ path, mode }) => ({
    path,
    loadComponent: loadMembers,
    data: {
      permission: [
        mode === 'list' ? 'member:list' : mode === 'create' ? 'member:create' : 'member:edit',
      ],
      mode,
      crumb: 'members',
    },
  })),
  {
    path: 'categories',
    loadComponent: () =>
      import('./features/directory/directory-page').then((module) => module.DirectoryPage),
    data: {
      permission: [
        'member:list',
        'department:list',
        'category:manage',
        'roles:manage',
        'settings:numbering',
      ],
      crumb: 'categories',
    },
  },
  {
    path: 'categories/ticket-types',
    loadComponent: loadCategories,
    data: { mode: 'list', permission: ['category:manage'], crumb: 'ticket_types' },
  },
  {
    path: 'categories/new',
    loadComponent: loadCategories,
    data: { mode: 'create', permission: ['category:manage'] },
  },
  {
    path: 'categories/:id/edit',
    loadComponent: loadCategories,
    data: { mode: 'edit', permission: ['category:manage'] },
  },
  {
    path: 'notifications',
    loadComponent: () =>
      import('./features/notifications/inbox-page').then((module) => module.InboxPage),
    data: {
      access: ['ADMIN', 'TECHNICIAN', 'DISPATCHER', 'USER'],
      crumb: 'notifications',
    },
  },
  {
    path: 'tasks',
    loadComponent: () => import('./features/tasks/tasks').then((module) => module.TasksPage),
    data: {
      access: ['ADMIN', 'TECHNICIAN', 'DISPATCHER'],
      permission: ['task:list', 'ticket:assign'],
      crumb: 'agent_desk',
    },
  },
  {
    path: 'reports',
    data: { permission: ['report:list'] },
    loadComponent: () => import('./features/overview/reports').then((module) => module.Reports),
  },
  {
    path: 'backup',
    loadComponent: () => import('./features/backups/backups').then((module) => module.BackupPage),
    data: { access: 'ADMIN', crumb: 'backups' },
  },
  {
    path: 'system-monitor',
    loadComponent: () => import('./features/system-monitor/system-monitor').then(module => module.SystemMonitor),
    data: { access: 'ADMIN', crumb: 'system_monitor' },
  },
  {
    path: 'profile',
    loadComponent: () => import('./features/profile/profile').then((module) => module.ProfilePage),
    data: { access: ['ADMIN', 'TECHNICIAN', 'DISPATCHER', 'USER'], crumb: 'profile' },
  },
  {
    path: 'settings/email',
    loadComponent: () => import('./features/settings/email-settings').then(module => module.EmailSettings),
    data: { access: 'ADMIN', crumb: 'smtp_settings' },
  },
  {
    path: 'settings/sla',
    loadComponent: () =>
      import('./features/settings/sla-settings').then((module) => module.SlaSettings),
    data: { permission: ['settings:sla'], crumb: 'sla_settings' },
  },
  {
    path: 'departments',
    pathMatch: 'full',
    redirectTo: '/admin-management/categories/departments',
  },
  {
    path: 'categories/roles',
    loadComponent: () =>
      import('./features/directory/access-roles').then((module) => module.AccessRoles),
    data: { permission: ['roles:manage'], crumb: 'access_roles' },
  },
  {
    path: 'categories/employee-numbering',
    loadComponent: () =>
      import('./features/directory/directory-numbering').then(
        (module) => module.DirectoryNumbering,
      ),
    data: { permission: ['settings:numbering'], crumb: 'numbering_settings' },
  },
  {
    path: 'categories/departments',
    loadComponent: () =>
      import('./features/organization/organization').then((module) => module.OrganizationPage),
    data: { permission: ['department:list'], crumb: 'org_departments', departments: true },
  },
  {
    path: 'settings/organizations',
    loadComponent: () =>
      import('./features/organization/organization').then((module) => module.OrganizationPage),
    data: { access: 'ADMIN', crumb: 'organization' },
  },
  {
    path: 'roles',
    pathMatch: 'full',
    redirectTo: '/admin-management/categories/roles',
  },
  {
    path: 'settings',
    loadComponent: () =>
      import('./features/settings/settings-page').then((module) => module.SettingsPage),
    data: { access: ['ADMIN', 'TECHNICIAN', 'DISPATCHER', 'USER'], crumb: 'settings' },
  },
  {
    path: 'bot-scenarios',
    loadComponent: () => import('./features/live-support/bot-scenarios').then(module => module.BotScenarios),
    data: { permission: ['scenario:list'], crumb: 'bot_scenarios' },
  },
  ...knowledgePages(false),
];

function knowledgePages(helpCenter: boolean): Routes {
  return (helpCenter ? ['guides', 'guides/:id', 'faq', 'faq/:id', 'knowledge', 'knowledge/:id'] : ['knowledge', 'knowledge/faq', 'knowledge/faq/:id', 'knowledge/:id']).map((path) => ({
    path,
    loadComponent: () =>
      import('./features/knowledge/knowledge-page').then((module) => module.KnowledgePage),
    data: { crumb: path.startsWith('faq') ? 'frequently_asked' : helpCenter ? 'knowledge_blog' : 'knowledge', publicOnly: helpCenter, adminFaq: !helpCenter && path.startsWith('knowledge/faq') },
  }));
}

const staff = ['ADMIN', 'TECHNICIAN', 'DISPATCHER'];

const helpPages: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () =>
      import('./features/help-center/help-home').then((module) => module.HelpHome),
    data: { crumb: 'help_center' },
  },
  ...knowledgePages(true),
];

const helpAccountPages: Routes = managementPages
  .filter(
    (route) =>
      route.data?.['resource'] === 'tickets' ||
      ['notifications', 'profile', 'settings'].includes(route.path ?? ''),
  )
  .map((route) => ({
    ...route,
    ...(route.path === 'tickets/:id/edit' ? { redirectTo: '/help-center/tickets/:id/view' } : {}),
    ...(route.path === 'tickets'
      ? {
          loadComponent: () =>
            import('./features/help-center/my-requests').then((module) => module.MyRequests),
        }
      : {}),
    data: { ...route.data, personal: true },
  }));

const legacyPortal: CanActivateFn = async (_, state) => {
  const session = inject(Session);
  const router = inject(Router);
  try {
    await session.initialize();
  } catch {
    return router.parseUrl('/login');
  }
  return router.parseUrl(
    (session.home.startsWith('/admin-management') ? '/admin-management' : '/help-center') +
      state.url,
  );
};

function legacyRedirect(base: string, skip = 0): RedirectFunction {
  return ({ url, queryParams, fragment }) =>
    inject(Router).createUrlTree([base, ...url.slice(skip).map((segment) => segment.path)], {
      queryParams,
      fragment: fragment ?? undefined,
    });
}

const managementRoutes: Routes = managementPages.map((route) => ({
  ...route,
  path: route.path ? 'admin-management/' + route.path : 'admin-management',
  ...(route.redirectTo ? {} : { canActivate: [requireSession] }),
  data: { access: staff, ...route.data, portal: 'management' },
}));

const personalSupport: Routes = [
  { ...transcript, data: { ...transcript.data, personal: true } },
  {
    path: 'live-support',
    loadComponent: loadLiveSupport,
    data: { personal: true, permission: ['chat:list'], crumb: 'live_support' },
  },
];
const helpRoutes: Routes = [...helpPages, ...helpAccountPages, ...personalSupport].map((route) => ({
  ...route,
  path: route.path ? 'help-center/' + route.path : '',
  ...(route.redirectTo ? {} : { canActivate: [requireSession] }),
  data: { ...route.data, portal: 'help' },
}));

const pages: Routes = [
  {
    path: 'my-organizations',
    loadComponent: () => import('./features/auth/my-organizations').then(module => module.MyOrganizations),
    canActivate: [requireSession],
    data: { personalAccount: true, crumb: 'my_organizations' },
  },
  {
    path: 'personal-profile',
    loadComponent: () => import('./features/profile/profile').then(module => module.ProfilePage),
    canActivate: [requireSession],
    data: { personalAccount: true, crumb: 'profile' },
  },
  {
    path: 'complete-password-change',
    loadComponent: () => import('./features/auth/password-recovery').then(module => module.PasswordRecovery),
    canActivate: [requireSession],
    data: { forced: true, resetting: true, crumb: 'set_required_password' },
  },
  ...['forgot-password', 'reset-password'].map((path) => ({
    path,
    loadComponent: () =>
      import('./features/auth/password-recovery').then((module) => module.PasswordRecovery),
    data: {
      resetting: path === 'reset-password',
      crumb: path === 'reset-password' ? 'reset_password' : 'forgot_password',
    },
  })),
  {
    path: 'register',
    loadComponent: loadOnboarding,
    data: { mode: 'register', crumb: 'register' },
  },
  {
    path: 'activate',
    loadComponent: loadOnboarding,
    data: { mode: 'activate', crumb: 'activate' },
  },
  {
    path: 'pending-assignment',
    loadComponent: loadOnboarding,
    canActivate: [requireSession],
    data: { mode: 'pending', pending: true, crumb: 'pending_assignment' },
  },
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login').then((module) => module.Login),
    data: { crumb: 'sign_in' },
  },
  ...helpRoutes,
  ...managementRoutes,
  { path: 'help-center', pathMatch: 'full', redirectTo: '/' },
  { path: 'dashboard/user', redirectTo: '/' },
  { path: 'management', pathMatch: 'full', redirectTo: '/admin-management' },
  ...managementPages
    .filter((route) => route.path)
    .map((route) => ({
      path: 'management/' + route.path,
      pathMatch: 'full' as const,
      redirectTo: legacyRedirect('/admin-management', 1),
    })),
  ...['knowledge', 'knowledge/:id'].map((path) => ({
    path,
    pathMatch: 'full' as const,
    redirectTo: legacyRedirect('/help-center'),
  })),
  ...managementPages
    .filter((route) => route.path && !route.path.startsWith('knowledge'))
    .map((route) =>
      helpAccountPages.some((page) => page.path === route.path)
        ? {
            ...route,
            redirectTo: undefined,
            loadComponent: route.loadComponent ?? loadWorkspace,
            canActivate: [legacyPortal],
          }
        : {
            path: route.path,
            pathMatch: 'full' as const,
            redirectTo: legacyRedirect('/admin-management'),
          },
    ),
  {
    path: '**',
    loadComponent: () => import('./features/overview/pages').then((module) => module.BlankPage),
    data: { title: 'page_not_found', message: 'check_the_address_or_go_back_to_the_overview' },
  },
];


let managementStyles: Promise<void> | undefined;

function loadManagementStyles(): Promise<void> {
  return managementStyles ??= new Promise<void>((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('management-surfaces.css', document.baseURI).href;
    link.onload = () => resolve();
    link.onerror = () => {
      link.remove();
      managementStyles = undefined;
      reject(new Error('Failed to load management styles'));
    };
    // Keep the original cascade. Shared controls follow the portal rules.
    const sharedStyles = document.head.querySelector('link[href*="styles-tail"][rel="stylesheet"]');
    document.head.insertBefore(link, sharedStyles);
  });
}

export const routes: Routes = pages.map(route =>
  route.redirectTo !== undefined || route.path === 'login'
    ? route
    : {
        ...route,
        resolve: {
          vocabulary: loadVocabulary,
          styles: loadManagementStyles,
        },
      },
);
