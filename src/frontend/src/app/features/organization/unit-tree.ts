import { TableToolbar } from '../../shared/ui/work-surfaces';
import { ConfirmDialogs } from '../../shared/ui/confirm-modal';
import { CustomSelect } from '../../shared/ui/custom-select';
import { EntityMark } from '../../shared/ui/entity-mark';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DataTable } from '../../shared/ui/data-table';
import { HttpClient } from '@angular/common/http';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { I18n, Translate, errorKey } from '../../core/i18n/i18n';
import {
  MemberRole,
  MemberStatus,
  OrganizationUnit,
  memberRoleLabel,
  memberStatusLabel,
} from '../../shared/data/iam';
import { Session } from '../../core/auth/session';
import { DropdownMenu } from '../../shared/ui/dropdown-menu';
import { BaseDrawer } from '../../shared/ui/base-drawer';
import { ApiResponse } from '../../core/http/api-response';
import { OrgCanvas } from './org-canvas';

export interface TreeMember {
  id: number;
  name: string;
  employeeCode: string | null;
  hasAvatar?: boolean;
  position?: string;
  unitId: number | null;
  role: MemberRole;
  status: MemberStatus;
}

interface TreeNode {
  key: string;
  name: string;
  code?: string;
  type: string;
  status?: MemberStatus | 'DISABLED';
  unit?: OrganizationUnit;
  member?: TreeMember;
  children: TreeNode[];
}

const url = '/api/v1/organizations/units';
const normalize = (text: string) =>
  text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
const empty = {
  name: '',
  code: '',
  parentId: null as number | null,
  isActive: true,
  workLocation: '',
  canProcessTickets: true,
  scopeCategories: null as number[] | null,
};

function byParent<T>(rows: T[], parent: (row: T) => number | null) {
  const grouped = new Map<number | null, T[]>();
  for (const row of rows) {
    const key = parent(row);
    const siblings = grouped.get(key);
    if (siblings) siblings.push(row);
    else grouped.set(key, [row]);
  }
  return grouped;
}

@Component({
  selector: 'app-unit-tree',
  imports: [
    TableToolbar,
    CustomSelect,
    DatePipe,
    DataTable,
    FormsModule,
    NgTemplateOutlet,
    DropdownMenu,
    Translate,
    OrgCanvas,
    BaseDrawer,
    EntityMark,
    RouterLink,
  ],
  templateUrl: './unit-tree.html',
})
export class UnitTree {
  readonly organization = input.required<{
    name: string;
    code: string;
    adminCount: number;
  }>();
  readonly chart = input(false);
  readonly flat = input(false);
  readonly toolbarStart = input<TemplateRef<unknown>>();
  readonly departmentsOnly = input(false);
  readonly editUnits = input(true);
  readonly categories = input<{ id: number; name: string }[]>([]);
  readonly units = input.required<OrganizationUnit[]>();
  readonly members = input.required<TreeMember[]>();
  readonly memberActions =
    input.required<TemplateRef<{ $implicit: TreeMember; compact: boolean }>>();
  readonly changed = output<void>();
  readonly editOrganization = output<void>();
  readonly viewOrganization = output<void>();
  readonly session = inject(Session);
  private readonly http = inject(HttpClient);
  private readonly confirms = inject(ConfirmDialogs);
  private readonly i18n = inject(I18n);
  readonly statusLabel = memberStatusLabel;
  readonly roleLabel = memberRoleLabel;

  constructor() {
    const query = inject(ActivatedRoute).queryParamMap.pipe(takeUntilDestroyed());
    afterNextRender(() => {
      if (!this.departmentsOnly()) return;
      query.subscribe((params) => {
        const id = Number(params.get('unit'));
        if (Number.isSafeInteger(id) && id > 0) this.openUnit(id);
      });
    });
  }

  avatarFor(member: TreeMember) {
    return member.hasAvatar && this.session.can('member:view')
      ? '/api/v1/users/' + member.id + '/avatar'
      : '';
  }

  membersIn(id: number) {
    return this.members().filter((member) => member.unitId === id);
  }

  childrenOf(id: number) {
    return this.units().filter((unit) => unit.parentId === id);
  }

  unitDepth(unit: OrganizationUnit) {
    let depth = 1;
    while (unit.parentId !== null && depth <= this.units().length) {
      const parent = this.units().find((row) => row.id === unit.parentId);
      if (!parent) break;
      unit = parent;
      depth++;
    }
    return depth;
  }
  readonly search = signal('');
  readonly status = signal('');
  readonly appliedStatus = computed(() => {
    const status = this.status();
    return this.departmentsOnly() && status === 'PENDING_ACTIVATION' ? '' : status;
  });
  readonly collapsed = signal(new Set<string>());
  readonly editing = signal<number | null | undefined>(undefined);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly saved = signal('');
  readonly detail = viewChild.required<ElementRef<HTMLDialogElement>>('unitDrawer');
  readonly previewUnit = signal<OrganizationUnit | null>(null);
  private baseline = '';
  readonly dirty = () =>
    this.editing() !== undefined && this.baseline !== JSON.stringify(this.form);
  readonly editor = viewChild<ElementRef<HTMLFormElement>>('unitEditor');
  form = { ...empty };

  readonly tree = computed(() => {
    const unitsByParent = byParent(this.units(), (unit) => unit.parentId);
    const membersByUnit = byParent(
      this.departmentsOnly() ? [] : this.members(),
      (member) => member.unitId,
    );
    const byUnit = (id: number | null): TreeNode[] =>
      (membersByUnit.get(id) ?? []).map((member) => ({
        key: 'member-' + member.id,
        name: member.name,
        code: member.employeeCode ?? undefined,
        type: memberRoleLabel(member.role),
        status: member.status,
        member,
        children: [],
      }));
    const branch = (parentId: number | null): TreeNode[] =>
      (unitsByParent.get(parentId) ?? []).map((unit) => ({
        key: 'unit-' + unit.id,
        name: unit.name,
        code: unit.code,
        type: 'unit_type',
        status: unit.isActive ? 'ACTIVE' : 'DISABLED',
        unit,
        children: [...branch(unit.id), ...byUnit(unit.id)],
      }));
    const root: TreeNode = {
      key: 'organization',
      ...this.organization(),
      type: 'organization',
      children: [
        ...branch(null),
        ...((membersByUnit.get(null)?.length ?? 0)
          ? [
              {
                key: 'unassigned',
                name: this.i18n.text('unit_unassigned'),
                type: 'members',
                children: byUnit(null),
              },
            ]
          : []),
      ],
    };
    const term = normalize(this.search().trim());
    const status = this.appliedStatus();
    const filter = (node: TreeNode, ancestorMatches = false): TreeNode | null => {
      const matchesText =
        ancestorMatches || normalize(node.name + ' ' + (node.code ?? '')).includes(term);
      const children = node.children
        .map((child) => filter(child, matchesText))
        .filter((child) => child !== null);
      return (matchesText && (!status || node.status === status)) || children.length
        ? { ...node, children }
        : null;
    };
    return filter(root);
  });

  readonly rows = computed(() => {
    const rows: { node: TreeNode; parent: string; depth: number }[] = [];
    const flatten = (node: TreeNode, parent = '', depth = 0) => {
      rows.push({ node, parent, depth });
      if (this.flat() || !this.collapsed().has(node.key)) {
        for (const child of node.children) flatten(child, node.name, depth + 1);
      }
    };
    const filtered = this.tree();
    if (filtered) {
      if (this.departmentsOnly()) {
        for (const unit of filtered.children) flatten(unit, filtered.name, 1);
      } else flatten(filtered);
    }
    return rows;
  });

  parentOptions() {
    const byId = new Map(this.units().map((unit) => [unit.id, unit]));
    return this.units().filter((unit) => {
      if (!unit.isActive && unit.id !== this.form.parentId) return false;
      for (
        let ancestor: OrganizationUnit | undefined = unit;
        ancestor;
        ancestor = byId.get(ancestor.parentId ?? 0)
      ) {
        if (ancestor.id === this.editing()) return false;
      }
      return true;
    });
  }

  setFilter(field: 'search' | 'status', value: string) {
    this[field].set(value);
    this.collapsed.set(new Set());
  }

  toggle(key: string) {
    const next = new Set(this.collapsed());
    if (next.has(key)) next.delete(key);
    else next.add(key);
    this.collapsed.set(next);
  }

  openUnit(id: number) {
    const unit = this.units().find((item) => item.id === id);
    if (!unit) return;
    this.previewUnit.set(unit);
    this.editing.set(undefined);
    this.error.set('');
    this.saved.set('');
    const dialog = this.detail().nativeElement;
    if (!dialog.open) dialog.showModal();
  }

  memberCount(unitId: number) {
    return this.members().filter((member) => member.unitId === unitId).length;
  }

  parentName(unit: OrganizationUnit) {
    return (
      this.units().find((parent) => parent.id === unit.parentId)?.name ?? this.organization().name
    );
  }

  edit(unit?: OrganizationUnit) {
    if (!this.editUnits() || !this.session.can(unit ? 'department:edit' : 'department:create'))
      return;
    this.previewUnit.set(unit ?? null);
    this.editing.set(unit?.id ?? null);
    this.form = { ...empty };
    if (unit) {
      const { code, name, parentId, isActive } = unit;
      this.form = {
        code,
        name,
        parentId,
        isActive,
        workLocation: unit.workLocation ?? '',
        canProcessTickets: unit.canProcessTickets ?? true,
        scopeCategories: unit.scopeCategories ?? null,
      };
    }
    this.baseline = JSON.stringify(this.form);
    this.error.set('');
    this.saved.set('');
    if (!this.detail().nativeElement.open) this.detail().nativeElement.showModal();
    requestAnimationFrame(() => {
      this.editor()?.nativeElement.querySelector('input')?.focus();
    });
  }

  save() {
    if (this.busy()) return;
    const drawer = this.detail().nativeElement;
    const closeAfterSave = drawer.dataset['closeAfterSave'] === 'true';
    delete drawer.dataset['closeAfterSave'];
    const id = this.editing();
    const request = id
      ? this.http.put<ApiResponse<OrganizationUnit>>(url + '/' + id, this.form)
      : this.http.post<ApiResponse<OrganizationUnit>>(url, this.form);
    this.busy.set(true);
    this.error.set('');
    this.saved.set('');
    request.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: ({ data }) => {
        this.previewUnit.set(data);
        this.editing.set(undefined);
        this.saved.set('unit_saved');
        if (closeAfterSave) drawer.close();
        this.changed.emit();
      },
      error: (error) => this.error.set(errorKey(error)),
    });
  }

  selectScope(id: number, enabled: boolean) {
    const selected = new Set(this.form.scopeCategories ?? []);
    if (enabled) selected.add(id);
    else selected.delete(id);
    this.form.scopeCategories = [...selected];
  }

  async askRemove(unit: OrganizationUnit) {
    if (
      this.busy() ||
      !(await this.confirms.ask({
        title: 'unit_delete_title',
        message: 'unit_delete_confirm',
        params: { name: unit.name },
        accept: 'delete_action',
        danger: true,
      }))
    )
      return;
    this.write(this.http.delete(url + '/' + unit.id), 'unit_deleted');
  }

  private write(request: ReturnType<HttpClient['delete']>, notice: string) {
    this.busy.set(true);
    this.error.set('');
    this.saved.set('');
    request.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => {
        this.editing.set(undefined);
        this.saved.set(notice);
        this.changed.emit();
      },
      error: (error) => this.error.set(errorKey(error)),
    });
  }
}
