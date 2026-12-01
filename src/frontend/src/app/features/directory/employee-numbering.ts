import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { ApiResponse } from '../../core/http/api-response';
import { errorKey, Translate } from '../../core/i18n/i18n';

interface EmployeeRule {
  prefix: string;
  digits: number;
  nextNumber: number;
  departmentPrefix: boolean;
}

@Component({
  imports: [FormsModule, RouterLink, Translate],
  template: `
    <header class="page-heading">
      <div>
        <h1>{{ 'employee_numbering' | t }}</h1>
        <p>{{ 'employee_numbering_help' | t }}</p>
      </div>
      <a class="secondary" routerLink="/admin-management/categories">{{ 'categories' | t }}</a>
    </header>
    @if (error()) {
      <p class="notice error" role="alert">{{ error() | t }}</p>
    }
    @if (saved()) {
      <p class="notice success" role="status">{{ 'employee_numbering_saved' | t }}</p>
    }
    @if (rule(); as draft) {
      <form class="panel editor" #form="ngForm" (ngSubmit)="save(draft)">
        <label class="field"
          >{{ 'employee_prefix' | t }}
          <input name="prefix" [(ngModel)]="draft.prefix" maxlength="10" />
        </label>
        <label class="field"
          >{{ 'employee_digits' | t }}
          <input
            name="digits"
            type="number"
            [(ngModel)]="draft.digits"
            required
            min="1"
            max="9"
            step="1"
          />
        </label>
        <label class="field"
          >{{ 'employee_next_number' | t }}
          <input
            name="next"
            type="number"
            [(ngModel)]="draft.nextNumber"
            required
            min="1"
            max="999999999"
            step="1"
          />
        </label>
        <label class="iam-check"
          ><input name="departmentPrefix" type="checkbox" [(ngModel)]="draft.departmentPrefix" />
          {{ 'employee_department_prefix' | t }}
        </label>
        <p class="muted">{{ 'employee_department_prefix_help' | t }}</p>
        <div>
          <span>{{ 'preview' | t }}</span> <b class="status-badge">{{ preview(draft) }}</b>
        </div>
        <div>
          <button class="primary" type="submit" [disabled]="form.invalid || busy()">
            {{ 'save_changes' | t }}
          </button>
        </div>
      </form>
    }
  `,
})
export class EmployeeNumbering {
  private readonly http = inject(HttpClient);
  private readonly url = '/api/v1/organizations/employee-numbering';
  readonly rule = signal<EmployeeRule | null>(null);
  readonly error = signal('');
  readonly saved = signal(false);
  readonly busy = signal(false);

  constructor() {
    this.http.get<ApiResponse<EmployeeRule>>(this.url).subscribe({
      next: ({ data }) => this.rule.set(data),
      error: (error) => this.error.set(errorKey(error)),
    });
  }

  preview(rule: EmployeeRule) {
    return (
      (rule.departmentPrefix ? 'IT-' : (rule.prefix ?? '').toUpperCase()) +
      String(rule.nextNumber ?? '').padStart(Math.min(9, rule.digits ?? 0), '0')
    );
  }

  save(rule: EmployeeRule) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.saved.set(false);
    this.http
      .put<ApiResponse<EmployeeRule>>(this.url, rule)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: ({ data }) => {
          this.rule.set(data);
          this.saved.set(true);
        },
        error: (error) => this.error.set(errorKey(error)),
      });
  }
}
