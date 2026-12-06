import { FilterToolbar, TableToolbar } from '../../shared/ui/work-surfaces';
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
import { RowSelection } from '../../shared/ui/batch-state-actions';

import { UnifiedDatePicker } from '../../shared/date/unified-date-picker';
import { AvatarUploader } from '../../shared/ui/avatar-uploader';
import { BaseDrawer } from '../../shared/ui/base-drawer';
import { ConfirmDialogs } from '../../shared/ui/confirm-modal';

type AccountMatch = { kind: 'NEW' | 'CONFLICT' } | {
  kind: 'LINK' | 'RETURNING' | 'LOCKED';
  userId: number;
  fullName: string;
  phone: string;
  birthDate: string | null;
  hasPassword: boolean;
  position: string;
  endReason: string | null;
};
type LinkedAccount = Extract<AccountMatch, { userId: number }>;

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
  birthDate: null as string | null,
  gender: null as Member['gender'],
  personalEmail: '',
  address: '',
  managerId: null as number | null,
  employmentStarted: null as string | null,
  employmentStatus: 'EMPLOYED' as NonNullable<Member['employmentStatus']>,
  sendActivation: true,
  sendAccessNotice: false,
};

@Component({
  imports: [
    TableToolbar,
    FilterToolbar,
    CustomSelect,
    DataTable,
    DatePipe,
    NgTemplateOutlet,
    AvatarUploader,
    UnifiedDatePicker,
    EntityMark,
    BaseDrawer,
    FormsModule,
    RouterLink,
    Translate,
    DropdownMenu,
  ],
  templateUrl: './members.html',
})
export class MembersPage implements OnInit {
  readonly mode = input.required<'list' | 'create' | 'edit'>();
  private readonly http = inject(HttpClient);
  private readonly dialogs = inject(ConfirmDialogs);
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
    (role) => role !== 'ADMIN' || (this.session.hasRole('ADMIN') && this.session.can('roles:manage')),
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
    this.rows().some((row) => this.selection.ids().has(row.id) && (!this.canEdit(row) || this.ended(row))),
  );
  readonly units = signal<OrganizationUnit[]>([]);
  readonly managers = signal<Pick<Member,'id' | 'fullName' | 'employeeCode'>[]>([]);
  readonly member = signal<Member | null>(null);
  readonly linkedAccount = signal<LinkedAccount | null>(null);
  readonly identityLocked = computed(() => Boolean(this.member()?.hasPassword || this.linkedAccount()?.hasPassword));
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
    if (this.session.can('member:list') && this.session.can('member:edit', 'member:create')) {
      this.http.get<ApiResponse<Pick<Member,'id' | 'fullName' | 'employeeCode'>[]>>(membersUrl + '/manager-choices')
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe({ next: ({ data }) => this.managers.set(data), error: (error) => this.error.set(errorKey(error)) });
    }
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
      const email = this.route.snapshot.queryParamMap.get('email');
      if (this.session.can('roles:manage') && this.assignable.includes(role)) this.form.role = role;
      if (email) {
        this.form.email = email;
        this.onEmailBlur();
      }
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
    if (!this.session.can('member:edit') || this.session.account()?.id === member.id ||
        member.role === 'ADMIN') return false;
    return this.session.hasRole('ADMIN') || member.accessRoleId == null;
  }

  canRenewInvitation(member: Member) {
    return member.status === 'PENDING_ACTIVATION' && (this.canEdit(member) ||
      (member.role === 'ADMIN' && this.session.hasRole('ADMIN') &&
        this.session.can('member:edit') && this.session.can('roles:manage')));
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
    this.linkedAccount.set(null);
    const { fullName, email, phone, unitId, position, customerTier, role, accessRoleId } =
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
      birthDate: member.birthDate ?? null,
      gender: member.gender ?? null,
      personalEmail: member.personalEmail ?? '',
      address: member.address ?? '',
      managerId: member.managerId ?? null,
      employmentStarted: member.employmentStarted ?? null,
      employmentStatus: member.employmentStatus ?? 'EMPLOYED',
      sendActivation: false,
      sendAccessNotice: false,
    };
    this.advancedAccess.set(accessRoleId !== null);
    this.baseline = JSON.stringify(this.form);
    this.file = null;
    this.removingAvatar = false;
  }

  async checkAccount() {
    const email = this.form.email.trim().toLowerCase();
    if (this.member() || !this.session.hasRole('ADMIN') || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
    const { data } = await firstValueFrom(this.http.post<ApiResponse<AccountMatch>>(membersUrl + '/account-lookup', { email }));
    if (this.form.email.trim().toLowerCase() !== email) return;
    if (data.kind === 'CONFLICT') {
      this.linkedAccount.set(null);
      this.error.set('api_MEMBER_DUPLICATE');
      return data;
    }
    if ('userId' in data) {
      this.linkedAccount.set(data);
      this.form.fullName = data.fullName;
      this.form.phone = data.phone;
      this.form.birthDate = data.birthDate;
      this.refreshCode();
    } else this.linkedAccount.set(null);
    return data;
  }

  onEmailEdited(email: string) {
    this.form.email = email;
    if (this.linkedAccount()) {
      this.form.fullName = this.form.phone = '';
      this.form.birthDate = null;
      this.form.sendAccessNotice = false;
    }
    this.linkedAccount.set(null);
    this.error.set('');
  }

  onEmailBlur() {
    void this.checkAccount().catch(error => this.error.set(errorKey(error)));
  }

  ended(member: Member) {
    return member.status === 'LOCKED' || member.status === 'INACTIVE';
  }

  async save() {
    if (this.busy()) return;
    const member = this.member();
    this.busy.set(true);
    this.error.set('');
    this.feedback.set('');
    try {
      const match = member ? undefined : await this.checkAccount();
      if (match?.kind === 'CONFLICT') return;
      const linked = match && 'userId' in match ? match : null;
      if (linked && !await this.dialogs.ask({
        title: 'membership_confirm_title', message: 'membership_confirm_' + linked.kind.toLowerCase(),
        params: { name: linked.fullName, position: linked.position || this.i18n.text('not_recorded'),
          reason: linked.endReason || this.i18n.text('not_recorded') },
        accept: 'membership_confirm_add', danger: linked.kind === 'LOCKED',
      })) return;
      const { unitId, role, accessRoleId, sendActivation, sendAccessNotice, personalEmail, ...details } = this.form;
      const fields = { ...details, personalEmail: personalEmail.trim() || null };
      const profile = this.session.can('roles:manage') ? { ...fields, role, accessRoleId } : member ? fields : { ...fields, role: 'USER' };
      const unitChange = unitId !== member?.unitId ? { unitId } : {};
      const request = member
        ? this.http.patch<ApiResponse<Member>>(membersUrl + '/' + member.id, {
            ...profile,
            ...unitChange,
          })
        : this.http.post<ApiResponse<Member>>(membersUrl, {
          ...profile, unitId, sendActivation: linked?.hasPassword ? false : sendActivation,
          ...(linked ? { confirmAccount: { userId: linked.userId, kind: linked.kind }, sendAccessNotice } : {}),
        });
      const { data } = await firstValueFrom(request);
      this.member.set(data);
      if (data.activationDelivery && data.activationDelivery !== 'SENT') {
        this.error.set('activation_delivery_' + data.activationDelivery);
      } else {
        this.feedback.set(data.activationDelivery === 'SENT' ? 'activation_delivery_SENT' :
          data.accessDelivery ? 'membership_notice_' + data.accessDelivery : 'member_saved');
      }
      if (data.invitation) this.showInvitation(data.invitation);
      if (data.status !== 'PENDING_ACTIVATION' || (member && data.email !== member.email))
        this.invitation.set(null);
      this.rows.update((rows) => rows.map((row) => (row.id === data.id ? data : row)));
      if (data.role !== member?.role) this.loadSpecialties(data);
      if (!data.hasPassword && this.file) {
        const form = new FormData();
        form.append('avatar', this.file);
        await firstValueFrom(this.http.post<void>(membersUrl + '/' + data.id + '/avatar', form));
        this.member.set({ ...data, hasAvatar: true });
        this.avatarRevision.update((value) => value + 1);
      } else if (!data.hasPassword && this.removingAvatar && data.hasAvatar) {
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

  async changeStatus(member: Member, status: 'INACTIVE' | 'LOCKED') {
    if (this.busy() || this.ended(member)) return;
    const reason = await this.dialogs.choose({
      title: status === 'LOCKED' ? 'membership_lock' : 'membership_leave',
      message: 'membership_end_help', params: { name: member.fullName },
      reasonLabel: 'membership_reason', accept: 'membership_confirm_action', danger: true,
    });
    if (!reason) return;
    this.busy.set(true);
    this.error.set('');
    this.feedback.set('');
    this.http
      .patch<ApiResponse<Member>>(membersUrl + '/' + member.id + '/membership', { status, reason })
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

  async batchLock() {
    const ids = [...this.selection.ids()];
    if (this.busy() || !ids.length || this.blockedSelection()) return;
    const reason = await this.dialogs.choose({ title: 'membership_lock', message: 'membership_batch_help',
      reasonLabel: 'membership_reason', accept: 'membership_confirm_action', danger: true });
    if (!reason) return;
    this.busy.set(true);
    this.error.set('');
    this.feedback.set('');
    this.http
      .patch<ApiResponse<{ count: number }>>(membersUrl + '/batch-state', { ids, isActive: false, reason })
      .subscribe({
        next: () => {
          this.invitation.set(null);
          this.feedback.set('batch_members_disabled');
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
    if (!this.canRenewInvitation(member) || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.feedback.set('');
    this.http
      .post<ApiResponse<{ delivery: NonNullable<Member['activationDelivery']>; sentAt?: string }>>(
        membersUrl + '/' + member.id + '/invitation', { sendEmail: true },
      )
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: ({ data }) => {
          if (data.delivery !== 'SENT') {
            this.error.set('activation_delivery_' + data.delivery);
            return;
          }
          this.feedback.set('activation_delivery_SENT');
          if (!data.sentAt) return;
          const updated = { ...member, invitationSentAt: data.sentAt };
          this.rows.update(rows => rows.map(row => row.id === updated.id ? updated : row));
          if (this.member()?.id === updated.id) this.member.set(updated);
        },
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
