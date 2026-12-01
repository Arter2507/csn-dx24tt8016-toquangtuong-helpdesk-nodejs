import { RightDrawer } from '../../shared/ui/right-drawer';
import { HttpClient } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize, forkJoin, of } from 'rxjs';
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
import { errorKey, Translate } from '../../core/i18n/i18n';
import { Session } from '../../core/auth/session';
import { SettingsNav } from '../settings/settings-nav';
import { TreeMember, UnitTree } from './unit-tree';
import { RowMenu } from '../../shared/ui/row-menu';

interface Organization {
  id: number;
  name: string;
  code: string;
  description: string;
  ownerName: string | null;
}

const views = [
  { key: 'tree', label: 'hierarchy_tree', icon: 'bi-diagram-3' },
  { key: 'graph', label: 'hierarchy_graph', icon: 'bi-bezier2' },
  { key: 'list', label: 'hierarchy_list', icon: 'bi-list-ul' },
] as const;

@Component({
  imports: [
    FormsModule,
    NgTemplateOutlet,
    RouterLink,
    RowMenu,
    Translate,
    SettingsNav,
    UnitTree,
    RightDrawer,
  ],
  templateUrl: './organization.html',
})
export class OrganizationPage {
  private readonly http = inject(HttpClient);
  private readonly workspace = inject(WorkspaceService);
  readonly session = inject(Session);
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
      members: (TreeMember & { department: string })[];
    }[]
  >([]);
  readonly treeMembers = computed(() => this.hierarchy().flatMap((group) => group.members));
  readonly views = views;
  readonly view = signal<(typeof views)[number]['key']>('tree');
  readonly editing = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly saved = signal(false);
  readonly pendingMember = signal<TreeMember | null>(null);
  readonly viewedMember = signal<(TreeMember & { department?: string; position?: string }) | null>(
    null,
  );
  private readonly memberDrawer = viewChild<ElementRef<HTMLDialogElement>>('orgMemberDrawer');

  previewMember(member: TreeMember) {
    this.viewedMember.set(this.treeMembers().find((row) => row.id === member.id) ?? member);
    this.memberDrawer()?.nativeElement.showModal();
  }
  private readonly organizationName = viewChild<ElementRef<HTMLInputElement>>('organizationName');
  form = { name: '', code: '', description: '' };

  constructor() {
    inject(ActivatedRoute)
      .queryParamMap.pipe(takeUntilDestroyed())
      .subscribe((params) => {
        this.view.set(views.find((view) => view.key === params.get('view'))?.key ?? 'tree');
      });
    this.load();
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
                .filter((row) => row['role'] === role)
                .map((row) => ({
                  id: Number(row['id']),
                  name: String(row['fullName']),
                  employeeCode: row['employeeCode'] == null ? null : String(row['employeeCode']),
                  unitId: row['unitId'] == null ? null : Number(row['unitId']),
                  role,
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

  edit(organization: Organization) {
    this.form = {
      name: organization.name,
      code: organization.code,
      description: organization.description,
    };
    this.editing.set(true);
    this.saved.set(false);
    this.error.set('');
    requestAnimationFrame(() => this.organizationName()?.nativeElement.focus());
  }

  canManageMember(member: TreeMember) {
    return (
      this.session.can('member:edit') &&
      member.role !== 'OWNER' &&
      (this.session.hasRole('OWNER') || (this.session.hasRole('ADMIN') && member.role !== 'ADMIN'))
    );
  }

  changeMemberStatus(member: TreeMember) {
    if (this.busy() || !this.canManageMember(member)) return;
    this.busy.set(true);
    this.error.set('');
    this.http
      .patch('/api/v1/users/' + member.id, { isActive: member.status === 'DISABLED' })
      .subscribe({
        next: () => this.load(),
        error: (error) => {
          this.error.set(errorKey(error));
          this.busy.set(false);
        },
      });
  }

  save() {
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
        },
        error: (error) => this.error.set(errorKey(error)),
      });
  }
}
