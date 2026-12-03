import { CustomSelect } from '../../shared/ui/custom-select';
import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { ApiResponse } from '../../core/http/api-response';
import { errorKey, Translate } from '../../core/i18n/i18n';

interface EmployeeRule {
  prefix: string;
  digits: number;
  nextNumber: number;
  prefixType: 'FIXED' | 'INITIALS';
  numberType: 'SEQUENTIAL' | 'RANDOM';
  departmentSuffix: boolean;
}

@Component({
  selector: 'app-employee-numbering',
  imports: [CustomSelect, FormsModule, Translate],
  template: `
    <section class="panel numbering-panel">
      <div>
        <h2>{{ 'employee_numbering' | t }}</h2>
        <p>{{ 'employee_numbering_help' | t }}</p>
      </div>

      @if (error()) {
        <p class="notice error" role="alert">{{ error() | t }}</p>
      }
      @if (saved()) {
        <p class="notice success" role="status">{{ 'employee_numbering_saved' | t }}</p>
      }
      @if (rule(); as draft) {
        <form class="editor" #form="ngForm" (ngSubmit)="save(draft)">
          <label class="field">
            {{ 'employee_prefix_type' | t }}
            <select appCustomSelect name="prefixType" [(ngModel)]="draft.prefixType">
              <option value="FIXED">{{ 'employee_prefix_fixed' | t }}</option>
              <option value="INITIALS">{{ 'employee_prefix_initials' | t }}</option>
            </select>
          </label>
          @if (draft.prefixType === 'FIXED') {
            <label class="field">
              {{ 'employee_prefix' | t }}
              <input name="prefix" [(ngModel)]="draft.prefix" maxlength="10" />
            </label>
          }
          <label class="field">
            {{ 'employee_number_type' | t }}
            <select appCustomSelect name="numberType" [(ngModel)]="draft.numberType">
              <option value="SEQUENTIAL">{{ 'employee_number_sequential' | t }}</option>
              <option value="RANDOM">{{ 'employee_number_random' | t }}</option>
            </select>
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
          @if (draft.numberType === 'SEQUENTIAL') {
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
          }
          <label class="iam-check"
            ><input name="departmentSuffix" type="checkbox" [(ngModel)]="draft.departmentSuffix" />
            {{ 'employee_department_suffix' | t }}
          </label>
          <p class="muted">{{ 'employee_department_suffix_help' | t }}</p>
          <div class="numbering-preview">
            <span>{{ 'preview' | t }}</span>
            <b class="status-badge">{{ preview(draft) }}</b>
          </div>
          <div>
            <button class="primary" type="submit" [disabled]="form.invalid || busy()">
              {{ 'save_changes' | t }}
            </button>
          </div>
        </form>
      }
    </section>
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
    const prefix = rule.prefixType === 'INITIALS' ? 'NVA-' : (rule.prefix ?? '').toUpperCase();
    const digits = Math.min(9, Math.max(1, rule.digits || 1));
    const number =
      rule.numberType === 'RANDOM'
        ? '1'.padStart(digits, '0')
        : String(rule.nextNumber ?? '').padStart(digits, '0');
    return prefix + number + (rule.departmentSuffix ? '-IT' : '');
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
