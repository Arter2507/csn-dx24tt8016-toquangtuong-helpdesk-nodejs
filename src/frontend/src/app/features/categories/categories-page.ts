import { FilterToolbar, TableToolbar } from '../../shared/ui/work-surfaces';
import { CustomSelect } from '../../shared/ui/custom-select';
import { EntityMark } from '../../shared/ui/entity-mark';
import { Session } from '../../core/auth/session';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { BaseDrawer } from '../../shared/ui/base-drawer';
import { DataTable } from '../../shared/ui/data-table';
import { DropdownMenu } from '../../shared/ui/dropdown-menu';
import { BatchStateActions, RowSelection } from '../../shared/ui/batch-state-actions';
import { Loading } from '../../shared/ui/loading';
import { Translate, I18n, errorKey } from '../../core/i18n/i18n';
import {
  ChangeDetectorRef,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Category } from './interfaces/category';
import { ApiResponse, PageMeta } from '../../core/http/api-response';
import { CategoryService } from './services/category.service';
import { Router, RouterLink } from '@angular/router';
import { catalogPaths } from './catalog';
@Component({
  selector: 'app-categories',
  imports: [
    TableToolbar,
    FilterToolbar,
    CustomSelect,
    DataTable,
    Translate,
    Loading,
    DropdownMenu,
    FormsModule,
    RouterLink,
    BatchStateActions,
    NgTemplateOutlet,
    DatePipe,
    BaseDrawer,
    EntityMark,
  ],
  templateUrl: './categories-page.html',
})
export class CategoriesPage implements OnInit {
  readonly i18n = inject(I18n);
  readonly session = inject(Session);
  private readonly http = inject(HttpClient);
  readonly usage = signal<{ tickets: number; units: { id: number; name: string }[] } | null>(null);
  readonly usageError = signal('');
  readonly children = computed(() =>
    this.catalog().filter((row) => row.parentId === this.preview()?.id),
  );
  private readonly service = inject(CategoryService);
  private readonly router = inject(Router);
  private readonly view = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly mode = input<'list' | 'create' | 'edit'>('list');
  readonly id = input<string>();
  readonly categoryDrawer = viewChild<ElementRef<HTMLDialogElement>>('categoryDrawer');
  readonly preview = signal<Category | null>(null);
  readonly editing = signal(false);
  readonly dirty = () => {
    const row = this.preview();
    return (
      this.editing() &&
      !!row &&
      (this.name !== row.name ||
        this.active !== row.isActive ||
        this.requireResolutionImage !== Boolean(row.requireResolutionImage) ||
        this.parentId !== (row.parentId ?? null))
    );
  };
  categories: Category[] = [];
  readonly catalog = signal<Category[]>([]);
  catalogError = '';
  requireResolutionImage = false;
  parentId: number | null = null;
  readonly catalogRows = computed(() =>
    catalogPaths(this.catalog(), (category) => this.i18n.category(category)),
  );
  readonly pathsById = computed(
    () => new Map(this.catalogRows().map((item) => [item.row.id, item.path])),
  );
  eligibleParents() {
    return this.catalogRows().filter(
      (item) =>
        item.row.id !== this.editingId &&
        item.ancestors.every((parent) => parent.id !== this.editingId) &&
        (item.row.isActive || !this.active),
    );
  }
  readonly selection = new RowSelection();
  get rowIds() {
    return this.categories.map((row) => row.id);
  }
  meta: PageMeta | null = null;
  search = '';
  page = 1;
  sortBy = 'id';
  sortOrder = 'asc';
  isActive = '';
  code = '';
  name = '';
  active = true;
  editingId: number | null = null;
  statusError = '';
  loading = false;
  saving = false;
  error = '';
  notice = '';
  applied = { search: '', active: '', sortBy: 'id', sortOrder: 'asc' };
  ngOnInit() {
    this.service.listAll().subscribe({
      next: (rows) => {
        this.catalog.set(rows);
        this.view.markForCheck();
      },
      error: (error) => {
        this.catalogError = this.message(error);
        this.view.markForCheck();
      },
    });
    this.notice =
      (this.router.lastSuccessfulNavigation()?.extras.info as { notice?: string } | undefined)
        ?.notice ?? '';
    if (this.mode() === 'list') this.load();
    if (this.mode() !== 'edit' || !this.id()) return;
    this.loading = true;
    this.service.find(this.id()!).subscribe({
      next: (result) => {
        this.edit(result.data);
        this.loading = false;
        this.view.markForCheck();
      },
      error: (err) => {
        this.error = this.message(err);
        this.loading = false;
        this.view.markForCheck();
      },
    });
  }
  load() {
    this.selection.clear();
    this.loading = true;
    this.error = '';
    const { search, active, sortBy, sortOrder } = this.applied;
    this.service.list(search, this.page, sortBy, sortOrder, active).subscribe({
      next: (result) => {
        this.categories = result.data;
        this.meta = result.meta;
        this.loading = false;
        this.view.markForCheck();
      },
      error: (err) => {
        this.error = this.message(err);
        this.loading = false;
        this.view.markForCheck();
      },
    });
  }
  toggleCategory(row: Category) {
    if (this.saving) return;
    this.saving = true;
    this.notice = this.statusError = '';
    const isActive = !row.isActive;
    this.service.update(row.id, { isActive }).subscribe({
      next: ({ data }) => {
        row.isActive = isActive;
        if (this.preview()?.id === data.id) this.preview.set(data);
        this.catalog.update((rows) =>
          rows.map((item) => (item.id === row.id ? { ...item, isActive } : item)),
        );
        this.saving = false;
        this.notice = isActive ? 'category_activated' : 'category_deactivated';
        this.page = 1;
        this.load();
        this.view.markForCheck();
      },
      error: (error) => {
        this.saving = false;
        this.statusError = this.message(error);
        this.view.markForCheck();
      },
    });
  }

  batchState(isActive: boolean) {
    if (this.loading || this.saving || !this.selection.ids().size) return;
    this.saving = true;
    this.notice = this.statusError = '';
    this.service.batchState([...this.selection.ids()], isActive).subscribe({
      next: () => {
        const selected = this.selection.ids();
        this.catalog.update((rows) =>
          rows.map((item) => (selected.has(item.id) ? { ...item, isActive } : item)),
        );
        this.saving = false;
        this.notice = isActive ? 'batch_categories_enabled' : 'batch_categories_disabled';
        this.page = 1;
        this.load();
      },
      error: (error) => {
        this.saving = false;
        this.statusError = this.message(error);
        this.view.markForCheck();
      },
    });
  }

  filter() {
    if (this.saving) return;
    this.applied = {
      search: this.search.trim(),
      active: this.isActive,
      sortBy: this.sortBy,
      sortOrder: this.sortOrder,
    };
    this.page = 1;
    this.load();
  }
  clearFilters() {
    this.search = this.isActive = '';
    this.sortBy = 'id';
    this.sortOrder = 'asc';
    this.filter();
  }
  openCategory(id: number, edit = false) {
    const row =
      this.categories.find((item) => item.id === id) ??
      this.catalog().find((item) => item.id === id);
    if (!row) return;
    this.error = '';
    this.notice = '';
    this.statusError = '';
    this.preview.set(row);
    this.edit(row);
    this.editing.set(edit);
    const dialog = this.categoryDrawer()?.nativeElement;
    if (dialog && !dialog.open) dialog.showModal();
    this.usage.set(null);
    this.usageError.set('');
    if (this.session.mode() === 'mysql') {
      this.http
        .get<ApiResponse<NonNullable<ReturnType<typeof this.usage>>>>(
          '/api/v1/categories/' + id + '/usage',
        )
        .subscribe({
          next: ({ data }) => {
            if (this.preview()?.id === id) this.usage.set(data);
          },
          error: (error) => {
            if (this.preview()?.id === id) this.usageError.set(errorKey(error));
          },
        });
    }
  }

  edit(row: Category) {
    this.editingId = row.id;
    this.code = row.code;
    this.name = row.name;
    this.parentId = row.parentId ?? null;
    this.active = row.isActive;
    this.requireResolutionImage = Boolean(row.requireResolutionImage);
  }
  save(form: NgForm) {
    if (this.saving) return;
    if (form.invalid) {
      form.form.markAllAsTouched();
      this.host.nativeElement.querySelector<HTMLElement>('.editor .ng-invalid:not(form)')?.focus();
      return;
    }
    this.saving = true;
    this.error = '';
    const proof = this.session.mode() === 'mysql' ? { requireResolutionImage: this.requireResolutionImage } : {};
    const request =
      this.editingId === null
        ? this.service.create({ code: this.code, name: this.name, parentId: this.parentId, ...proof })
        : this.service.update(this.editingId, {
            name: this.name,
            isActive: this.active,
            parentId: this.parentId,
            ...proof,
          });
    request.subscribe({
      next: ({ data }) => {
        this.saving = false;
        const notice = this.editingId === null ? 'category_added' : 'category_updated';
        if (this.mode() === 'list') {
          this.preview.set(data);
          this.catalog.update((rows) => rows.map((row) => (row.id === data.id ? data : row)));
          this.editing.set(false);
          this.notice = notice;
          this.load();
          this.view.markForCheck();
        } else
          void this.router.navigateByUrl('/admin-management/categories/ticket-types', {
            info: { notice },
          });
      },
      error: (err) => {
        this.saving = false;
        this.error = this.message(err);
        this.view.markForCheck();
      },
    });
  }
  private message(err: HttpErrorResponse) {
    return errorKey(err);
  }
}
