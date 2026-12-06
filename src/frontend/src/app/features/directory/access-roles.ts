import { TableToolbar } from '../../shared/ui/work-surfaces';
import { ConfirmDialogs } from '../../shared/ui/confirm-modal';
import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable, finalize } from 'rxjs';
import { ApiResponse } from '../../core/http/api-response';
import { Session } from '../../core/auth/session';
import { errorKey, I18n, Translate } from '../../core/i18n/i18n';
import {
  AccessRole,
  AccessRoleCatalog,
  DefaultAccessRole,
  DataScope,
  MemberRole,
  memberRoleLabel,
} from '../../shared/data/iam';
import { BaseDrawer } from '../../shared/ui/base-drawer';
import { DropdownMenu } from '../../shared/ui/dropdown-menu';

const groups = [
  [
    'ticket',
    [
      'ticket:list',
      'ticket:view',
      'ticket:create',
      'ticket:edit',
      'ticket:comment',
      'ticket:archive',
      'ticket:merge',
      'ticket:assign',
      'ticket:priority',
      'ticket:close',
      'ticket:claim',
      'ticket:route',
    ],
  ],
  [
    'chat',
    [
      'chat:list',
      'chat:view',
      'chat:create',
      'chat:edit',
      'chat:queue',
      'chat:claim',
      'chat:close',
      'chat:convert',
    ],
  ],
  ['task', ['task:list', 'task:edit']],
  ['bot_scenarios', ['scenario:list', 'scenario:write', 'scenario:manage']],
  ['knowledge', ['knowledge:list', 'knowledge:contribute', 'knowledge:review']],
  [
    'member',
    [
      'member:list',
      'member:view',
      'member:create',
      'member:edit',
      'department:list',
      'department:create',
      'department:edit',
      'department:archive',
    ],
  ],
  [
    'configuration',
    ['report:list', 'settings:sla', 'settings:numbering', 'category:manage', 'roles:manage', 'organization:edit'],
  ],
] as const;

type Draft = {
  id: number;
  name: string;
  description: string;
  baseRole: MemberRole;
  dataScope?: DataScope | null;
  taskScope?: DataScope | null;
  permissions: string[];
  defaultRole?: MemberRole;
};

@Component({
  imports: [TableToolbar, FormsModule, RouterLink, Translate, DropdownMenu, BaseDrawer],
  templateUrl: './access-roles.html',
  styleUrl: './access-roles.css',
})
export class AccessRoles {
  private readonly confirms = inject(ConfirmDialogs);
  private readonly http = inject(HttpClient);
  private readonly i18n = inject(I18n);
  private readonly session = inject(Session);
  private readonly url = '/api/v1/organizations/roles';
  private readonly editor = viewChild.required<ElementRef<HTMLDialogElement>>('editor');
  readonly catalog = signal<AccessRoleCatalog | null>(null);
  readonly selected = signal<Draft | null>(null);
  readonly target = signal<DefaultAccessRole | null>(null);
  readonly error = signal('');
  readonly busy = signal(false);
  readonly notice = signal('');
  readonly readOnly = signal(false);
  readonly groups = groups;
  readonly scopes = ['PERSONAL', 'DEPARTMENT', 'ORGANIZATION'] as const;
  readonly label = memberRoleLabel;
  private initial = '';

  readonly replacements = computed(() => {
    const data = this.catalog();
    const target = this.target();
    const rankAllows = (role: MemberRole) => role !== 'ADMIN' || this.session.can('roles:manage');
    return [
      ...(data?.defaults ?? [])
        .filter((row) => row.active && row.role !== target?.role && rankAllows(row.role))
        .map((row) => ({ id: row.role, label: this.i18n.text(this.label(row.role)) })),
      ...(data?.roles ?? [])
        .filter((row) => rankAllows(row.baseRole))
        .map((row) => ({ id: 'custom:' + row.id, label: row.name })),
    ];
  });

  constructor() {
    this.load();
  }

  load() {
    this.http.get<ApiResponse<AccessRoleCatalog>>(this.url).subscribe({
      next: ({ data }) => this.catalog.set(data),
      error: (error) => this.error.set(errorKey(error)),
    });
  }

  edit(role?: AccessRole | DefaultAccessRole, readOnly = false, copy = false) {
    const data = this.catalog();
    if (!data) return;
    let draft: Draft;
    if (!role)
      draft = {
        id: 0,
        name: '',
        description: '',
        baseRole: 'USER',
        dataScope: 'PERSONAL',
        taskScope: 'PERSONAL',
        permissions: [],
      };
    else if ('role' in role) {
      const name = this.i18n.text(this.label(role.role));
      draft = {
        id: 0,
        name,
        description: role.description,
        permissions: [...role.permissions],
        baseRole: role.role,
        defaultRole: copy ? undefined : role.role,
      };
    } else
      draft = {
        ...role,
        taskScope: role.taskScope ?? role.dataScope,
        permissions: [...role.permissions],
      };
    if (copy) {
      draft.id = 0;
      draft.dataScope = 'PERSONAL';
      draft.taskScope = 'PERSONAL';
      draft.permissions = draft.permissions.filter((key) => data.permissionKeys.includes(key));
      draft.name = this.i18n.text('access_role_copy_name', { name: draft.name }).slice(0, 80);
    }
    this.error.set('');
    this.notice.set('');
    this.initial = JSON.stringify(draft);
    this.selected.set(draft);
    this.readOnly.set(readOnly);
    this.editor().nativeElement.showModal();
  }

  readonly dirty = () =>
    !this.readOnly() && !!this.selected() && this.initial !== JSON.stringify(this.selected());
  changeScope(role: Draft, key: 'dataScope' | 'taskScope', scope: DataScope) {
    this.selected.set({ ...role, [key]: scope });
  }

  scopeLabel(role: Pick<Draft, 'dataScope' | 'baseRole'>) {
    return role.dataScope ? 'access_data_scope_' + role.dataScope : this.label(role.baseRole);
  }
  locked(role: Draft, key: string) {
    if (!role.defaultRole) return false;
    const original = this.catalog()?.defaults.find((item) => item.role === role.defaultRole);
    return original?.permissions.includes(key) ?? false;
  }
  enabled(role: Draft, key: string) {
    const data = this.catalog();
    const available = role.defaultRole
      ? data?.defaultAvailable[role.defaultRole]
      : role.id && !role.dataScope
        ? data?.available[role.baseRole as AccessRole['baseRole']]
        : data?.permissionKeys;
    return !!available?.includes(key);
  }
  selectable(role: Draft, keys: readonly string[]) {
    return keys.filter((key) => this.enabled(role, key) && !this.locked(role, key));
  }
  allChecked(role: Draft, keys: readonly string[]) {
    return keys.every((key) => role.permissions.includes(key));
  }
  toggle(role: Draft, keys: readonly string[], active: boolean) {
    const selected = this.selectable(role, keys);
    const permissions = active
      ? [...new Set([...role.permissions, ...selected])]
      : role.permissions.filter((key) => !selected.includes(key));
    this.selected.set({ ...role, permissions });
  }

  save(role: Draft) {
    if (this.readOnly()) return;
    const { id, name, description, baseRole, dataScope, taskScope, permissions } = role;
    const body = {
      name,
      description,
      ...(dataScope ? { dataScope, taskScope: taskScope ?? dataScope } : { baseRole }),
      permissions,
    };
    const request = role.defaultRole
      ? this.http.put(this.url + '/default/' + role.defaultRole, { description, permissions })
      : id
        ? this.http.put(this.url + '/' + id, body)
        : this.http.post(this.url, body);
    this.write(request, 'access_role_saved');
  }

  async changeState(role: DefaultAccessRole) {
    this.target.set(role);
    this.error.set('');
    const requiresReplacement = role.active && role.members > 0;
    const replacement = await this.confirms.choose({
      title: role.active ? 'deactivate_action' : 'activate_action',
      message: requiresReplacement ? 'access_role_replace_help' : 'confirm_role_state',
      params: { count: role.members, name: this.i18n.text(this.label(role.role)) },
      accept: role.active ? 'deactivate_action' : 'activate_action',
      ...(requiresReplacement
        ? { choices: this.replacements(), choiceLabel: 'access_role_replacement' }
        : {}),
    });
    this.target.set(null);
    if (replacement === null) return;
    const body = {
      active: !role.active,
      ...(replacement.startsWith('custom:')
        ? { replacementAccessRoleId: Number(replacement.slice(7)) }
        : replacement
          ? { replacementRole: replacement }
          : {}),
    };
    this.write(
      this.http.put(this.url + '/default/' + role.role + '/state', body),
      'access_role_saved',
    );
  }

  async archive(role: AccessRole) {
    if (
      !(await this.confirms.ask({
        title: 'delete_action',
        message: 'access_role_archive_confirm',
        accept: 'delete_action',
        danger: true,
      }))
    )
      return;
    this.write(this.http.delete(this.url + '/' + role.id), 'access_role_archived');
  }
  permissionLabel(key: string) {
    const [group, action] = key.split(':');
    return group === 'ticket' && action === 'claim'
      ? this.i18n.text('permission_ticket_claim')
      : ['task', 'knowledge', 'department', 'member', 'scenario'].includes(group)
        ? this.i18n.text('permission_' + group + '_' + action)
        : this.i18n.text('permission_' + action);
  }

  private write(request: Observable<unknown>, message: string) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    request.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => {
        this.editor().nativeElement.close();
        this.notice.set(message);
        this.load();
      },
      error: (error) => this.error.set(errorKey(error)),
    });
  }
}
