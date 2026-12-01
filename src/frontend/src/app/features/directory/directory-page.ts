import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Session } from '../../core/auth/session';
import { Translate } from '../../core/i18n/i18n';

@Component({
  imports: [RouterLink, Translate],
  templateUrl: './directory-page.html',
})
export class DirectoryPage {
  private readonly session = inject(Session);
  readonly entries = computed(() =>
    [
      {
        path: '/admin-management/users',
        icon: 'bi-people',
        label: 'directory_users',
        permission: 'member:list',
        description: 'directory_users_description',
      },
      {
        path: '/admin-management/categories/ticket-types',
        permission: 'category:manage',
        icon: 'bi-tags',
        label: 'ticket_types',
        description: 'manage_request_categories_and_their_availability',
      },
      {
        path: '/admin-management/categories/departments',
        permission: 'department:list',
        icon: 'bi-building',
        label: 'org_departments',
        description: 'directory_departments_description',
      },
      {
        path: '/admin-management/categories/roles',
        permission: 'roles:manage',
        icon: 'bi-shield-lock',
        label: 'access_roles',
        description: 'access_roles_help',
      },
      {
        path: '/admin-management/categories/employee-numbering',
        permission: 'settings:numbering',
        icon: 'bi-hash',
        label: 'employee_numbering',
        description: 'employee_numbering_help',
      },
    ].filter((entry) => this.session.can(entry.permission)),
  );
}
