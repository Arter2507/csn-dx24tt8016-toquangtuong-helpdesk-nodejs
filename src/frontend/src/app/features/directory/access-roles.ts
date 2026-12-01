import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { ApiResponse } from '../../core/http/api-response';
import { errorKey, I18n, Translate } from '../../core/i18n/i18n';
import { AccessRole, AccessRoleCatalog, memberRoleLabel } from '../../shared/data/iam';

const groups = [
  [
    'ticket',
    [
      'list',
      'view',
      'create',
      'edit',
      'comment',
      'archive',
      'merge',
      'assign',
      'priority',
      'close',
    ],
  ],
  ['chat', ['list', 'view', 'create', 'edit', 'queue', 'claim', 'close', 'convert']],
  ['member', ['list', 'view', 'create', 'edit']],
  ['department', ['list', 'create', 'edit', 'archive']],
  ['report', ['list']],
  ['settings', ['sla', 'numbering']],
  ['category', ['manage']],
  ['roles', ['manage']],
] as const;

@Component({
  imports: [FormsModule, RouterLink, Translate],
  templateUrl: './access-roles.html',
})
export class AccessRoles {
  private readonly http = inject(HttpClient);
  private readonly i18n = inject(I18n);
  private readonly url = '/api/v1/organizations/roles';
  readonly catalog = signal<AccessRoleCatalog | null>(null);
  readonly selected = signal<AccessRole | null>(null);
  readonly error = signal('');
  readonly busy = signal(false);
  readonly notice = signal('');
  readonly groups = groups;
  readonly scopes = ['USER', 'TECHNICIAN', 'DISPATCHER'] as const;
  readonly label = memberRoleLabel;

  constructor() {
    this.load();
  }

  load() {
    this.http.get<ApiResponse<AccessRoleCatalog>>(this.url).subscribe({
      next: ({ data }) => this.catalog.set(data),
      error: (error) => this.error.set(errorKey(error)),
    });
  }

  edit(role?: AccessRole) {
    this.error.set('');
    this.notice.set('');
    this.selected.set(
      role
        ? { ...role, permissions: [...role.permissions] }
        : { id: 0, name: '', baseRole: 'USER', permissions: [] },
    );
  }

  changeScope(role: AccessRole, scope: AccessRole['baseRole']) {
    this.selected.set({
      ...role,
      baseRole: scope,
      permissions: role.permissions.filter((key) =>
        this.catalog()?.available[scope]?.includes(key),
      ),
    });
  }

  toggle(role: AccessRole, key: string, active: boolean) {
    const permissions = active
      ? [...role.permissions, key]
      : role.permissions.filter((item) => item !== key);
    this.selected.set({ ...role, permissions });
  }

  save({ id, name, baseRole, permissions }: AccessRole) {
    const body = { name, baseRole, permissions };
    this.write(
      id ? this.http.put(this.url + '/' + id, body) : this.http.post(this.url, body),
      'access_role_saved',
    );
  }

  archive(role: AccessRole) {
    if (!window.confirm(this.i18n.text('access_role_archive_confirm'))) return;
    this.write(this.http.delete(this.url + '/' + role.id), 'access_role_archived');
  }

  private write(request: ReturnType<HttpClient['delete']>, message: string) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    request.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => {
        this.selected.set(null);
        this.notice.set(message);
        this.load();
      },
      error: (error) => this.error.set(errorKey(error)),
    });
  }
}
