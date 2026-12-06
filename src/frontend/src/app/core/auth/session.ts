import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import {
  catchError,
  finalize,
  firstValueFrom,
  map,
  Observable,
  of,
  shareReplay,
  switchMap,
  tap,
  throwError,
} from 'rxjs';
import { ApiResponse } from '../http/api-response';

export interface Account {
  id: number;
  fullName: string;
  email: string;
  username?: string | null;
  roleCodes: string[];
  permissions: string[];
  accessRoleId: number | null;
  accessRoleName: string | null;
  dataScope?: 'PERSONAL' | 'DEPARTMENT' | 'ORGANIZATION' | null;
  taskScope?: Account['dataScope'];
  isActive: boolean;
  role: 'ADMIN' | 'DISPATCHER' | 'TECHNICIAN' | 'USER' | null;
  organizationId: number | null;
  organizationName: string | null;
  position: string | null;
  hasAvatar: boolean;
  status: 'ACTIVE' | 'UNASSIGNED';
  membershipStatus?: 'ACTIVE' | 'PENDING_ACTIVATION' | 'LOCKED' | 'INACTIVE' | null;
  mustChangePassword?: boolean;
  tempPasswordReason?: 'ACTIVATION' | 'RECOVERY' | null;
}

@Injectable({ providedIn: 'root' })
export class Session {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  readonly mode = signal<'demo' | 'mysql' | null>(null);
  readonly account = signal<Account | null>(null);
  readonly avatarRevision = signal(0);
  private initialization?: Promise<void>;
  private refreshing?: Observable<Account>;

  hasRole(role: string) {
    if (role === 'USER') return this.account()?.role === 'USER';
    return this.account()?.roleCodes.includes(role) ?? false;
  }

  allows(role: string) {
    return this.hasRole(role);
  }

  can(...keys: string[]) {
    if (this.account()?.mustChangePassword) return false;
    return keys.some((key) => this.account()?.permissions?.includes(key));
  }

  get home() {
    if (this.account()?.mustChangePassword) return '/complete-password-change';
    if (this.account()?.status === 'UNASSIGNED') return '/pending-assignment';
    if (this.account()?.accessRoleId) {
      if (this.can('member:list', 'department:list', 'category:manage', 'settings:numbering'))
        return '/admin-management/categories';
      if (this.can('member:create')) return '/admin-management/users/new';
      if (this.can('report:list')) return '/admin-management/reports';
      if (this.can('chat:queue')) return '/admin-management/live-support';
      if (this.can('task:list')) return '/admin-management/tasks';
      if (
        (!this.hasRole('USER') || (this.account()?.dataScope && this.can('ticket:view'))) &&
        this.can('ticket:list')
      )
        return '/admin-management/tickets';
      if (this.can('settings:sla')) return '/admin-management/settings/sla';
      return '/';
    }
    return this.allows('ADMIN') || this.hasRole('DISPATCHER') || this.hasRole('TECHNICIAN')
      ? '/admin-management'
      : '/';
  }

  initialize() {
    return (this.initialization ??= firstValueFrom(
      this.http.get<ApiResponse<'demo' | 'mysql'>>('/api/v1/auth/mode').pipe(
        switchMap(({ data }) => {
          this.mode.set(data);
          if (data !== 'mysql') return throwError(() => new Error('MySQL API required'));
          return this.http.get<ApiResponse<Account>>('/api/v1/auth/me').pipe(
            map((response) => response.data),
            catchError((error) =>
              error.status === 401 ? this.refresh() : throwError(() => error),
            ),
            catchError((error) => (error.status === 401 ? of(null) : throwError(() => error))),
          );
        }),
        tap((account) => this.account.set(account)),
        map(() => undefined),
      ),
    ).catch((error) => {
      this.initialization = undefined;
      throw error;
    }));
  }

  login(identifier: string, password: string) {
    return this.http
      .post<ApiResponse<Account>>('/api/v1/auth/login', { identifier, password })
      .pipe(tap(({ data }) => this.account.set(data)));
  }

  refresh() {
    return (this.refreshing ??= this.http
      .post<ApiResponse<Account>>('/api/v1/auth/refresh', {})
      .pipe(
        map(({ data }) => data),
        tap((account) => this.account.set(account)),
        finalize(() => (this.refreshing = undefined)),
        shareReplay(1),
      ));
  }

  logout() {
    return this.http.post<void>('/api/v1/auth/logout', {}).pipe(
      tap(() => {
        this.expired(false);
        void this.router.navigateByUrl('/login', { replaceUrl: true });
      }),
    );
  }

  expired(redirect = true) {
    const hadAccount = !!this.account();
    this.account.set(null);
    if (hadAccount && redirect) void this.router.navigateByUrl('/login');
  }

  updateProfile(fullName: string, email: string) {
    return this.http
      .patch<ApiResponse<Account>>('/api/v1/auth/me', { fullName, email })
      .pipe(tap(({ data }) => this.account.set(data)));
  }

  assignmentRequired() {
    const current = this.account();
    if (current?.organizationId) {
      this.account.set({ ...current, status: 'UNASSIGNED', organizationId: null, organizationName: null,
        role: null, roleCodes: [], permissions: [], accessRoleId: null, accessRoleName: null, position: null });
      void this.router.navigateByUrl('/pending-assignment', { replaceUrl: true });
    }
  }

  changePassword(currentPassword: string, newPassword: string) {
    return this.http
      .patch<void>('/api/v1/auth/me/password', { currentPassword, newPassword })
      .pipe(tap(() => this.expired()));
  }

  completePasswordChange(password: string) {
    return this.http.post<ApiResponse<Account>>('/api/v1/auth/complete-password-change', { password })
      .pipe(tap(({ data }) => this.account.set(data)));
  }
}

export const requireSession: CanActivateFn = async (route, state) => {
  const session = inject(Session);
  const router = inject(Router);
  try {
    await session.initialize();
  } catch {
    return router.parseUrl('/login');
  }
  const account = session.account();
  if (!account) {
    return router.createUrlTree(['/login'], { queryParams: { next: state.url } });
  }
  if (account.mustChangePassword) {
    return route.data['forced'] ? true : router.parseUrl('/complete-password-change');
  }
  if (route.data['forced']) return router.parseUrl(session.home);
  if (route.data['personalAccount']) return true;
  if (account.status !== 'ACTIVE' || !account.organizationId) {
    return route.data['pending'] ? true : router.parseUrl('/pending-assignment');
  }
  if (route.data['pending']) return router.parseUrl(session.home);
  if (route.data['portal'] === 'management' && !session.home.startsWith('/admin-management'))
    return router.parseUrl('/');
  if (route.data['builtInOnly'] && account.accessRoleId) return router.parseUrl(session.home);
  const permission: string[] | undefined = route.data['permission'];
  if (permission?.length) return session.can(...permission) ? true : router.parseUrl(session.home);
  const access: string | string[] | undefined = route.data['access'];
  return !access ||
    (Array.isArray(access) ? access.some((role) => session.hasRole(role)) : session.hasRole(access))
    ? true
    : router.parseUrl(session.home);
};

export const renewSession: HttpInterceptorFn = (request, next) => {
  if (
    !request.url.startsWith('/api/v1/') ||
    /^\/api\/v1\/auth\/(mode|login|register|activate|refresh|logout)$/.test(request.url)
  )
    return next(request);
  const session = inject(Session);
  return next(request).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 403 && error.error?.error?.code === 'ACCESS_PENDING_ASSIGNMENT') {
        session.assignmentRequired();
      }
      if (!(error instanceof HttpErrorResponse) || error.status !== 401 || !session.account()) {
        return throwError(() => error);
      }
      return session.refresh().pipe(
        catchError((refreshError) => {
          if (refreshError.status === 401) session.expired();
          return throwError(() => refreshError);
        }),
        switchMap(() => next(request)),
      );
    }),
  );
};
