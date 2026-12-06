import { ConfirmDialogs } from '../../shared/ui/confirm-modal';
import { EntityMark } from '../../shared/ui/entity-mark';
import { BaseDrawer } from '../../shared/ui/base-drawer';
import { HttpClient } from '@angular/common/http';
import { Component, computed, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, of } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiResponse } from '../../core/http/api-response';
import { WorkspaceService } from '../../shared/data/workspace.service';
import {
  memberRoleLabel,
  memberRoles,
  memberStatusLabel,
  MemberRole,
  MemberStatus,
  OrganizationUnit,
} from '../../shared/data/iam';
import { errorKey, I18n, Translate } from '../../core/i18n/i18n';
import { Session } from '../../core/auth/session';
import { SettingsNav } from '../settings/settings-nav';
import { TreeMember, UnitTree } from './unit-tree';
import { DropdownMenu } from '../../shared/ui/dropdown-menu';

interface Organization {
  id: number;
  name: string;
  code: string;
  description: string;
  adminCount: number;
}

const views = [
  { key: 'tree', label: 'hierarchy_tree', icon: 'bi-diagram-3' },
  { key: 'graph', label: 'hierarchy_graph', icon: 'bi-bezier2' },
  { key: 'list', label: 'hierarchy_list', icon: 'bi-list-ul' },
] as const;

@Component({
  imports: [
    FormsModule,
    RouterLink,
    DropdownMenu,
    Translate,
    SettingsNav,
    UnitTree,
    BaseDrawer,
    EntityMark,
  ],
  templateUrl: './organization.html',
  styleUrl: './organization.css',
})
export class OrganizationPage {
  private readonly confirms = inject(ConfirmDialogs);
  private readonly http = inject(HttpClient);
  private readonly workspace = inject(WorkspaceService);
  readonly session = inject(Session);
  private readonly i18n = inject(I18n);
  readonly roles = memberRoles;
  readonly roleLabel = memberRoleLabel;
  readonly statusLabel = memberStatusLabel;
  readonly departments = input(false);
  readonly organization = signal<Organization | null>(null);
  readonly categories = signal<{ id: number; name: string }[]>([]);
  readonly units = signal<OrganizationUnit[]>([]);
  readonly hierarchy = signal<
    {
      role: MemberRole;
      members: (TreeMember & { department: string; email: string })[];
    }[]
  >([]);
  readonly treeMembers = computed(() => this.hierarchy().flatMap((group) => group.members));
  readonly views = views;
  readonly view = signal<(typeof views)[number]['key']>('tree');
  readonly editing = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly saved = signal(false);
  readonly viewedMember = signal<(TreeMember & { department?: string; position?: string }) | null>(
    null,
  );
  private readonly memberDrawer = viewChild<ElementRef<HTMLDialogElement>>('orgMemberDrawer');

  previewMember(member: TreeMember) {
    this.viewedMember.set(this.treeMembers().find((row) => row.id === member.id) ?? member);
    this.memberDrawer()?.nativeElement.showModal();
  }
  private readonly organizationName = viewChild<ElementRef<HTMLInputElement>>('organizationName');
  private readonly details = viewChild<ElementRef<HTMLDialogElement>>('orgDetails');
  readonly employeeRule = signal<{
    prefix: string;
    digits: number;
    prefixType: string;
    numberType: string;
    departmentSuffix: boolean;
  } | null>(null);
  readonly slaPolicy = signal<{ enabled: boolean } | null>(null);
  form = { name: '', code: '', description: '' };
  private editBaseline = '';
  readonly organizationDirty = () =>
    this.editing() && this.editBaseline !== JSON.stringify(this.form);

  showOrganization() {
    this.editing.set(false);
    const dialog = this.details()?.nativeElement;
    if (dialog && !dialog.open) dialog.showModal();
  }

  async cancelOrganizationEdit(canSave: boolean) {
    if (!this.organizationDirty()) {
      this.editing.set(false);
      return;
    }
    const choice = await this.confirms.leave(canSave);
    if (choice === 'save') this.save(true);
    if (choice === 'discard') this.editing.set(false);
  }

  async removeFromRole(member: TreeMember) {
    if (
      !this.canManageMember(member) ||
      !this.session.can('roles:manage') ||
      member.role === 'USER' ||
      this.busy()
    )
      return;
    if (
      !(await this.confirms.ask({
        title: 'org_remove_role',
        message: 'org_remove_role_confirm',
        params: { name: member.name },
        accept: 'org_remove_role',
        danger: true,
      }))
    )
      return;
    this.error.set('');
    this.busy.set(true);
    this.http.patch('/api/v1/users/' + member.id, { role: 'USER', accessRoleId: null }).subscribe({
      next: () => this.load(),
      error: (error) => {
        this.error.set(errorKey(error));
        this.busy.set(false);
      },
    });
  }

  constructor() {
    inject(ActivatedRoute)
      .queryParamMap.pipe(takeUntilDestroyed())
      .subscribe((params) => {
        this.view.set(views.find((view) => view.key === params.get('view'))?.key ?? 'tree');
      });
    this.load();
    if (!this.departments()) {
      if (this.session.can('settings:numbering')) {
        this.http
          .get<ApiResponse<NonNullable<ReturnType<typeof this.employeeRule>>>>(
            '/api/v1/organizations/employee-numbering',
          )
          .pipe(
            catchError(() => of(null)),
            takeUntilDestroyed(),
          )
          .subscribe((response) => this.employeeRule.set(response?.data ?? null));
      }
      if (this.session.can('settings:sla')) {
        this.http
          .get<ApiResponse<{ enabled: boolean }>>('/api/v1/settings/sla')
          .pipe(
            catchError(() => of(null)),
            takeUntilDestroyed(),
          )
          .subscribe((response) => this.slaPolicy.set(response?.data ?? null));
      }
    }
  }

  load() {
    this.busy.set(true);
    this.error.set('');
    forkJoin([
      this.http.get<ApiResponse<Organization>>('/api/v1/organizations'),
      this.session.can('member:list') ? this.workspace.listAll('users') : of([]),
      this.http.get<ApiResponse<OrganizationUnit[]>>('/api/v1/organizations/units'),
      this.http.get<ApiResponse<{ id: number; name: string }[]>>('/api/v1/knowledge/categories'),
    ])
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: ([{ data }, rows, { data: units }, { data: categories }]) => {
          this.organization.set(data);
          this.units.set(units);
          this.categories.set(categories);
          this.hierarchy.set(
            this.roles.map((role) => ({
              role,
              members: rows
                .filter((row) => row['role'] === role && (row['status'] === 'ACTIVE' || row['status'] === 'PENDING_ACTIVATION'))
                .map((row) => ({
                  id: Number(row['id']),
                  name: String(row['fullName']),
                  hasAvatar: Boolean(row['hasAvatar']),
                  employeeCode: row['employeeCode'] == null ? null : String(row['employeeCode']),
                  unitId: row['unitId'] == null ? null : Number(row['unitId']),
                  role,
                  email: String(row['email'] ?? ''),
                  department: String(row['department'] ?? ''),
                  position: String(row['position'] ?? ''),
                  status: row['status'] as MemberStatus,
                })),
            })),
          );
        },
        error: (error) => this.error.set(errorKey(error)),
      });
  }

  canEditOrganization() {
    return this.session.hasRole('ADMIN') && this.session.can('organization:edit');
  }

  edit(organization: Organization) {
    if (!this.canEditOrganization()) return;
    const dialog = this.details()?.nativeElement;
    if (dialog && !dialog.open) this.showOrganization();
    this.form = {
      name: organization.name,
      code: organization.code,
      description: organization.description,
    };
    this.editBaseline = JSON.stringify(this.form);
    this.editing.set(true);
    this.saved.set(false);
    this.error.set('');
    requestAnimationFrame(() => this.organizationName()?.nativeElement.focus());
  }

  canManageMember(member: TreeMember) {
    return (
      this.session.can('member:edit') &&
      member.role !== 'ADMIN' &&
      member.id !== this.session.account()?.id &&
      this.session.hasRole('ADMIN')
    );
  }

  async changeMemberStatus(member: TreeMember, status: 'INACTIVE' | 'LOCKED') {
    if (this.busy() || !this.canManageMember(member)) return;
    const reason = await this.confirms.choose({
      title: status === 'LOCKED' ? 'membership_lock' : 'membership_leave',
      message: 'membership_end_help', params: { name: member.name },
      reasonLabel: 'membership_reason', accept: 'membership_confirm_action', danger: true,
    });
    if (!reason) return;
    this.busy.set(true);
    this.error.set('');
    this.http
      .patch('/api/v1/users/' + member.id + '/membership', { status, reason })
      .subscribe({
        next: () => this.load(),
        error: (error) => {
          this.error.set(errorKey(error));
          this.busy.set(false);
        },
      });
  }

  save(close = false) {
    if (this.busy()) return;
    const drawer = this.details()?.nativeElement;
    const closeAfterSave = close || drawer?.dataset['closeAfterSave'] === 'true';
    if (drawer) delete drawer.dataset['closeAfterSave'];
    this.busy.set(true);
    this.error.set('');
    this.http
      .put<ApiResponse<Organization>>('/api/v1/organizations', this.form)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: ({ data }) => {
          this.organization.set(data);
          this.editing.set(false);
          this.saved.set(true);
          if (closeAfterSave) drawer?.close();
        },
        error: (error) => this.error.set(errorKey(error)),
      });
  }
}
