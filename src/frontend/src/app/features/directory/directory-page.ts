import { HttpClient } from '@angular/common/http';
import { ApiResponse } from '../../core/http/api-response';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Session } from '../../core/auth/session';
import { Translate } from '../../core/i18n/i18n';

@Component({
  imports: [RouterLink, Translate],
  templateUrl: './directory-page.html',
})
export class DirectoryPage {
  private readonly session = inject(Session);
  private readonly http = inject(HttpClient);
  readonly counts = signal<Record<string, number>>({});
  readonly numbering = signal<{ prefix: string; prefixType: string } | null>(null);
  readonly entries = computed(() =>
    [
      {
        path: '/admin-management/users',
        icon: 'bi-people',
        label: 'directory_users',
        permission: 'member:list',
        metric: 'directory_member_count',
        description: 'directory_users_description',
      },
      {
        path: '/admin-management/categories/ticket-types',
        permission: 'category:manage',
        metric: 'directory_category_count',
        icon: 'bi-tags',
        label: 'ticket_types',
        description: 'manage_request_categories_and_their_availability',
      },
      {
        path: '/admin-management/categories/departments',
        permission: 'department:list',
        metric: 'directory_department_count',
        icon: 'bi-building',
        label: 'org_departments',
        description: 'directory_departments_description',
      },
      {
        path: '/admin-management/categories/roles',
        permission: 'roles:manage',
        metric: 'directory_role_count',
        icon: 'bi-shield-lock',
        label: 'access_roles',
        description: 'access_roles_help',
      },
      {
        path: '/admin-management/settings',
        params: { section: 'numbering' },
        permission: 'settings:numbering',
        icon: 'bi-hash',
        label: 'employee_numbering',
        description: 'employee_numbering_help',
      },
    ].filter((entry) => this.session.can(entry.permission)),
  );

  constructor() {
    for (const [key, url] of [
      ['member:list', '/api/v1/users?pageSize=1'],
      ['category:manage', '/api/v1/categories?pageSize=1'],
    ]) {
      if (!this.session.can(key)) continue;
      this.http.get<ApiResponse<unknown[]>>(url).subscribe({
        next: ({ meta }) => {
          if (meta) this.count(key, meta.totalItems);
        },
        error: () => undefined,
      });
    }
    if (this.session.mode() !== 'mysql') return;
    if (this.session.can('department:list')) {
      this.http.get<ApiResponse<unknown[]>>('/api/v1/organizations/units').subscribe({
        next: ({ data }) => this.count('department:list', data.length),
        error: () => undefined,
      });
    }
    if (this.session.can('roles:manage')) {
      this.http
        .get<ApiResponse<{ roles: unknown[]; system: object }>>('/api/v1/organizations/roles')
        .subscribe({
          next: ({ data }) =>
            this.count('roles:manage', data.roles.length + Object.keys(data.system).length),
          error: () => undefined,
        });
    }
    if (this.session.can('settings:numbering')) {
      this.http
        .get<ApiResponse<{ prefix: string; prefixType: string }>>(
          '/api/v1/organizations/employee-numbering',
        )
        .subscribe({
          next: ({ data }) => this.numbering.set(data),
          error: () => undefined,
        });
    }
  }

  private count(key: string, count: number) {
    this.counts.update((counts) => ({ ...counts, [key]: count }));
  }
}
