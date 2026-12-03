import { FilterToolbar } from '../../shared/ui/work-surfaces';
import { CustomSelect } from '../../shared/ui/custom-select';
import { EntityMark } from '../../shared/ui/entity-mark';
import { DataTable } from '../../shared/ui/data-table';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  catchError,
  EMPTY,
  finalize,
  firstValueFrom,
  forkJoin,
  map,
  Subject,
  switchMap,
  timer,
} from 'rxjs';
import { Category } from '../categories/interfaces/category';
import { ApiResponse, PageMeta } from '../../core/http/api-response';
import { CategoryService } from '../categories/services/category.service';
import { WorkspaceService } from '../../shared/data/workspace.service';
import {
  AccessRoleChoices,
  Invitation,
  Member,
  OrganizationUnit,
  memberRoles,
  memberRoleLabel,
  memberStatuses,
  memberStatusLabel,
} from '../../shared/data/iam';
import { errorKey, I18n, Translate } from '../../core/i18n/i18n';
import { Session } from '../../core/auth/session';
import { DropdownMenu } from '../../shared/ui/dropdown-menu';
import { BatchStateActions, RowSelection } from '../../shared/ui/batch-state-actions';

import { AvatarUploader } from '../../shared/ui/avatar-uploader';
import { BaseDrawer } from '../../shared/ui/base-drawer';

const membersUrl = '/api/v1/users';
const emptyForm = {
  fullName: '',
  email: '',
  phone: '',
  accessRoleId: null as number | null,
  unitId: null as number | null,
  position: '',
  customerTier: 'STANDARD' as Member['customerTier'],
  role: 'USER' as Member['role'],
  isActive: true,
};

@Component({
  imports: [
    FilterToolbar,
    CustomSelect,
    DataTable,
    DatePipe,
    NgTemplateOutlet,
    AvatarUploader,
    EntityMark,
    BaseDrawer,
    FormsModule,
    RouterLink,
    Translate,
    DropdownMenu,
    BatchStateActions,
  ],
  templateUrl: './members.html',
})
export class MembersPage implements OnInit {
  readonly mode = input.required<'list' | 'create' | 'edit'>();
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  readonly session = inject(Session);
  private readonly workspace = inject(WorkspaceService);
  private readonly categories = inject(CategoryService);
  private readonly destroy = inject(DestroyRef);
  private readonly filters = new Subject<{ page: number; delay: number }>();
  readonly i18n = inject(I18n);
  readonly roles = memberRoles;
  readonly statuses = memberStatuses;
  readonly roleLabel = memberRoleLabel;
  readonly statusLabel = memberStatusLabel;
  readonly assignable = memberRoles.filter(
    (role) => role !== 'OWNER' && (role !== 'ADMIN' || this.session.hasRole('OWNER')),
  );
  readonly accessRoles = signal<AccessRoleChoices['roles']>([]);
  readonly activeDefaults = signal<Member['role'][] | null>(null);
  readonly drawer = viewChild<ElementRef<HTMLDialogElement>>('memberDrawer');
  readonly drawerEditing = signal(false);
  private baseline = '';
  readonly dirty = () =>
    this.drawerEditing() &&
    (this.baseline !== JSON.stringify(this.form) || this.file !== null || this.removingAvatar);
  readonly rows = signal<Member[]>([]);
  readonly selection = new RowSelection();
  readonly rowIds = computed(() => this.rows().map((row) => row.id));
  readonly blockedSelection = computed(() =>
    this.rows().some((row) => this.selection.ids().has(row.id) && !this.canEdit(row)),
  );
  readonly units = signal<OrganizationUnit[]>([]);
  readonly member = signal<Member | null>(null);
  readonly page = signal<PageMeta | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly feedback = signal('');
  readonly copiedContact = signal('');
  readonly invitation = signal<(Invitation & { url: string }) | null>(null);
  readonly avatarRevision = signal(0);
  readonly employeeCode = signal('');
  readonly advancedAccess = signal(false);
  private readonly codeQueries = new Subject<{ name: string; unitId: number | null }>();
  readonly specialties = signal<Category[] | null>(null);
  readonly selected = new Set<number>();
  form = { ...emptyForm };
  search = '';
  role = '';
  status = '';
  file: File | null = null;
  removingAvatar = false;

  ngOnInit() {
    if (this.mode() === 'list') {
      this.filters
        .pipe(
          switchMap(({ page, delay }) =>
            timer(delay).pipe(
              switchMap(() => this.requestPage(page)),
              catchError((error) => {
                this.error.set(errorKey(error));
                return EMPTY;
              }),
            ),
          ),
          takeUntilDestroyed(this.destroy),
        )
        .subscribe(({ data, meta }) => {
          this.rows.set(data);
          this.page.set(meta);
        });
      this.load();
      if (this.session.can('member:view')) {
        this.route.queryParamMap
          .pipe(
            switchMap((params) => {
              const id = Number(params.get('member'));
              return Number.isSafeInteger(id) && id > 0
                ? this.http.get<ApiResponse<Member>>(membersUrl + '/' + id).pipe(
                    map(({ data }) => ({ data, edit: params.get('edit') === '1' })),
                    catchError((err) => {
                      this.error.set(errorKey(err));
                      return EMPTY;
                    }),
                  )
                : EMPTY;
            }),
            takeUntilDestroyed(this.destroy),
          )
          .subscribe(({ data, edit }) => this.showMember(data, edit));
      }
    }
    if (this.session.can('member:create', 'member:edit'))
      this.http.get<ApiResponse<OrganizationUnit[]>>('/api/v1/organizations/units').subscribe({
        next: ({ data }) => this.units.set(data),
        error: (error) => this.error.set(errorKey(error)),
      });
    if (this.session.can('roles:manage')) {
      this.http
        .get<ApiResponse<AccessRoleChoices>>('/api/v1/organizations/roles/choices')
        .subscribe({
          next: ({ data }) => {
            this.activeDefaults.set(data.activeDefaults);
            this.accessRoles.set(
              data.roles.filter((role) => this.assignable.includes(role.baseRole)),
            );
            if (this.mode() === 'create' && !data.activeDefaults.includes(this.form.role)) {
              const role = this.assignable.find((value) => data.activeDefaults.includes(value));
              if (role) this.form.role = role;
            }
          },
          error: (error) => this.error.set(errorKey(error)),
        });
    }
    if (this.mode() === 'edit') this.loadMember();
    if (this.mode() === 'create') {
      const role = this.route.snapshot.queryParamMap.get('role') as Member['role'];
      if (this.session.can('roles:manage') && this.assignable.includes(role)) this.form.role = role;
      this.codeQueries
        .pipe(
          switchMap(({ name, unitId }) =>
            timer(180).pipe(
              switchMap(() =>
                this.http.get<ApiResponse<{ code: string }>>(
                  '/api/v1/organizations/employee-numbering/preview',
                  {
                    params: { fullName: name, ...(unitId == null ? {} : { unitId }) },
                  },
                ),
              ),
              catchError(() => {
                this.employeeCode.set('');
                return EMPTY;
              }),
            ),
          ),
          takeUntilDestroyed(this.destroy),
        )
        .subscribe(({ data }) => this.employeeCode.set(data.code));
      this.refreshCode();
    }
  }

  refreshCode() {
    if (this.mode() === 'create' && !this.member()) {
      this.codeQueries.next({ name: this.form.fullName, unitId: this.form.unitId });
    }
  }

  toggleAccess(enabled: boolean) {
    this.advancedAccess.set(enabled);
    if (!enabled) this.form.accessRoleId = null;
  }

  canEdit(member: Member) {
    if (!this.session.can('member:edit') || this.session.account()?.id === member.id) return false;
    if (this.session.hasRole('ADMIN')) return this.assignable.some((role) => role === member.role);
    return member.role !== 'OWNER' && member.role !== 'ADMIN' && member.accessRoleId == null;
  }

  load(page = 1, delay = 0) {
    this.filters.next({ page, delay });
  }

  private requestPage(page: number) {
    this.selection.clear();
    this.busy.set(true);
    this.error.set('');
    let params = new HttpParams().set('page', page).set('pageSize', 15).set('sortBy', 'fullName');
    if (this.search.trim()) params = params.set('search', this.search.trim());
    if (this.role) params = params.set('filter', this.role);
    if (this.status) params = params.set('status', this.status);
    return this.http
      .get<ApiResponse<Member[]>>(membersUrl, { params })
      .pipe(finalize(() => this.busy.set(false)));
  }

  loadMember() {
    this.busy.set(true);
    this.error.set('');
    const id = Number(this.route.snapshot.paramMap.get('id'));
    this.http
      .get<ApiResponse<Member>>(membersUrl + '/' + id)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: ({ data }) => {
          this.populate(data);
          this.loadSpecialties(data);
        },
        error: (error) => this.error.set(errorKey(error)),
      });
  }

  openMember(id: number, edit = false) {
    const row = this.rows().find((item) => item.id === id);
    if (!row || !this.session.can('member:view', 'member:edit')) return;
    this.showMember(row, edit);
  }

  async copyContact(value: string, field: string) {
    try {
      await navigator.clipboard.writeText(value);
      this.copiedContact.set(field);
    } catch {
      this.error.set('drawer_copy_error');
    }
  }

  private showMember(row: Member, edit = false) {
    this.error.set('');
    this.copiedContact.set('');
    this.feedback.set('');
    this.invitation.set(null);
    this.populate(row);
    this.drawerEditing.set(edit && this.canEdit(row));
    const dialog = this.drawer()?.nativeElement;
    if (dialog && !dialog.open) dialog.showModal();
    this.loadSpecialties(row);
  }

  private populate(member: Member) {
    this.member.set(member);
    const { fullName, email, phone, unitId, position, customerTier, role, accessRoleId, status } =
      member;
    this.form = {
      fullName,
      email,
      phone,
      unitId,
      position,
      customerTier,
      role,
      accessRoleId,
      isActive: status !== 'DISABLED',
    };
    this.advancedAccess.set(accessRoleId !== null);
    this.baseline = JSON.stringify(this.form);
    this.file = null;
    this.removingAvatar = false;
  }

  async save() {
    if (this.busy()) return;
    const member = this.member();
    const { isActive, unitId, role, accessRoleId, ...fields } = this.form;
    const profile = this.session.can('roles:manage')
      ? { ...fields, role, accessRoleId }
      : member
        ? fields
        : { ...fields, role: 'USER' };
    const unitChange = unitId !== member?.unitId ? { unitId } : {};
    this.busy.set(true);
    this.error.set('');
    this.feedback.set('');
    try {
      const request = member
        ? this.http.patch<ApiResponse<Member>>(membersUrl + '/' + member.id, {
            ...profile,
            ...unitChange,
            isActive,
          })
        : this.http.post<ApiResponse<Member>>(membersUrl, { ...profile, unitId });
      const { data } = await firstValueFrom(request);
      this.member.set(data);
      this.feedback.set('member_saved');
      if (data.invitation) this.showInvitation(data.invitation);
      if (data.status !== 'PENDING_ACTIVATION' || (member && data.email !== member.email))
        this.invitation.set(null);
      this.rows.update((rows) => rows.map((row) => (row.id === data.id ? data : row)));
      if (data.role !== member?.role) this.loadSpecialties(data);
      if (this.file) {
        const form = new FormData();
        form.append('avatar', this.file);
        await firstValueFrom(this.http.post<void>(membersUrl + '/' + data.id + '/avatar', form));
        this.member.set({ ...data, hasAvatar: true });
        this.avatarRevision.update((value) => value + 1);
      } else if (this.removingAvatar && data.hasAvatar) {
        await firstValueFrom(this.http.delete<void>(membersUrl + '/' + data.id + '/avatar'));
        this.member.set({ ...data, hasAvatar: false });
      }
      const savedMember = this.member()!;
      this.rows.update((rows) => rows.map((row) => (row.id === data.id ? savedMember : row)));
      this.populate(savedMember);
      this.drawerEditing.set(false);
      if (this.mode() === 'list' && this.status && this.status !== savedMember.status) this.load();
    } catch (error) {
      this.error.set(errorKey(error));
    } finally {
      this.busy.set(false);
    }
  }

  changeStatus(member: Member) {
    this.busy.set(true);
    this.error.set('');
    this.feedback.set('');
    this.http
      .patch<ApiResponse<Member>>(membersUrl + '/' + member.id, {
        isActive: member.status === 'DISABLED',
      })
      .subscribe({
        next: ({ data }) => {
          this.rows.update((rows) => rows.map((row) => (row.id === member.id ? data : row)));
          if (this.member()?.id === data.id) this.populate(data);
          if (this.status && this.status !== data.status) this.load();
          else this.busy.set(false);
          this.feedback.set('member_saved');
          this.invitation.set(null);
        },
        error: (error) => {
          this.error.set(errorKey(error));
          this.busy.set(false);
        },
      });
  }

  batchState(isActive: boolean) {
    const ids = [...this.selection.ids()];
    if (this.busy() || !ids.length || this.blockedSelection()) return;
    this.busy.set(true);
    this.error.set('');
    this.feedback.set('');
    this.http
      .patch<ApiResponse<{ count: number }>>(membersUrl + '/batch-state', { ids, isActive })
      .subscribe({
        next: () => {
          this.invitation.set(null);
          this.feedback.set(isActive ? 'batch_members_enabled' : 'batch_members_disabled');
          this.load();
        },
        error: (error) => {
          this.error.set(errorKey(error));
          this.busy.set(false);
        },
      });
  }

  chooseAvatar(file: File | null) {
    this.file = file;
    this.removingAvatar = file === null;
  }

  avatarUrl(member: Member) {
    return membersUrl + '/' + member.id + '/avatar?revision=' + this.avatarRevision();
  }

  invite(member: Member) {
    this.busy.set(true);
    this.error.set('');
    this.http
      .post<ApiResponse<Invitation>>(membersUrl + '/' + member.id + '/invitation', {})
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: ({ data }) => this.showInvitation(data),
        error: (error) => this.error.set(errorKey(error)),
      });
  }

  private showInvitation(invitation: Invitation) {
    this.invitation.set({ ...invitation, url: new URL(invitation.path, document.baseURI).href });
    this.feedback.set('');
  }

  async copyInvitation() {
    const invitation = this.invitation();
    if (!invitation) return;
    try {
      await navigator.clipboard.writeText(invitation.url);
      this.feedback.set('invitation_copied');
    } catch {
      this.feedback.set('invitation_copy_manual');
    }
  }

  private loadSpecialties(member: Member) {
    this.specialties.set(null);
    this.selected.clear();
    const technical =
      member.role === 'TECHNICIAN' ||
      (!!member.dataScope &&
        ['ticket:edit', 'ticket:claim', 'ticket:route'].some((key) =>
          member.permissions?.includes(key),
        ));
    if (!technical || !this.session.hasRole('ADMIN') || !this.canEdit(member)) return;
    forkJoin([this.categories.listAll(), this.workspace.specialties(member.id)]).subscribe({
      next: ([categories, { data }]) => {
        this.specialties.set(categories);
        for (const id of data) this.selected.add(id);
      },
      error: (error) => this.error.set(errorKey(error)),
    });
  }

  toggleSpecialty(id: number, checked: boolean) {
    if (checked) this.selected.add(id);
    else this.selected.delete(id);
  }

  saveSpecialties(member: Member) {
    this.busy.set(true);
    this.error.set('');
    this.workspace
      .saveSpecialties(member.id, [...this.selected])
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => this.feedback.set('specialties_saved'),
        error: (error) => this.error.set(errorKey(error)),
      });
  }
}
