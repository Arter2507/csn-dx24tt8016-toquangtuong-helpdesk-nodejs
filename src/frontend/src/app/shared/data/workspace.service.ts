import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { silentRequest } from '../../core/http/network-progress';
import { inject, Injectable } from '@angular/core';
import { EMPTY, expand, map, reduce } from 'rxjs';
import { ApiResponse } from '../../core/http/api-response';
import { Session } from '../../core/auth/session';
import {
  Resource,
  Row,
  TechnicianOption,
  RoutingOptions,
  TicketAudit,
  TicketComment,
  TicketDetails,
  Value,
} from './workspace.types';

@Injectable({ providedIn: 'root' })
export class WorkspaceService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);

  list(resource: Resource | 'reports/tickets', query: Record<string, string | number>) {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== '') params = params.set(key, value);
    }
    return this.http.get<ApiResponse<Row[]>>('/api/v1/' + resource, { params });
  }

  listAll(resource: Resource | 'reports/tickets', query: Record<string, string | number> = {}) {
    if (resource === 'users' && !this.session.can('member:list')) {
      return this.http
        .get<ApiResponse<Row[]>>('/api/v1/directory')
        .pipe(map((response) => response.data));
    }
    const load = (page: number) => this.list(resource, { ...query, page, pageSize: 100 });
    return load(1).pipe(
      expand((response) =>
        response.meta && response.meta.page < response.meta.totalPages
          ? load(response.meta.page + 1)
          : EMPTY,
      ),
      map((response) => response.data),
      reduce((rows, page) => [...rows, ...page], [] as Row[]),
    );
  }

  specialties(id: number) {
    return this.http.get<ApiResponse<number[]>>('/api/v1/users/' + id + '/categories');
  }

  saveSpecialties(id: number, categoryIds: number[]) {
    return this.http.put<ApiResponse<number[]>>('/api/v1/users/' + id + '/categories', {
      categoryIds,
    });
  }

  comments(id: number) {
    return this.http.get<{
      data: TicketComment[];
      meta: {
        chatExpiresAt: string | null;
        status: string;
        version: number;
        firstResponseAt: string | null;
        resolvedAt: string | null;
      };
    }>('/api/v1/tickets/' + id + '/comments', {
      context: new HttpContext().set(silentRequest, true),
    });
  }

  ticketAction(
    id: number,
    version: number,
    action:
      | 'transitions'
      | 'assignee'
      | 'priority'
      | 'triage'
      | 'sla-hold'
      | 'classification'
      | 'routing'
      | 'claim'
      | 'transfer',
    changes: Record<string, Value>,
    files: File[] = [],
  ) {
    const url = `/api/v1/tickets/${id}/${action}`;
    const body = { version, ...changes };
    return action === 'transitions'
      ? this.http.post<ApiResponse<Row & TicketDetails>>(url, this.commentPayload(body, files))
      : this.http.put<ApiResponse<Row & TicketDetails>>(url, body);
  }

  ticketHistory(id: number) {
    return this.http.get<ApiResponse<TicketAudit[]>>(`/api/v1/tickets/${id}/history`);
  }

  previewTicketNumber(categoryId: number) {
    return this.http.get<ApiResponse<{ code: string }>>('/api/v1/tickets/number-preview', {
      params: { categoryId },
    });
  }

  private commentPayload(body: object, files: File[]) {
    if (!files.length) return body;
    const data = new FormData();
    data.append('ticket', JSON.stringify(body));
    for (const file of files) data.append('attachments', file, file.name);
    return data;
  }

  addComment(
    id: number,
    body: string,
    internal: boolean,
    options: {
      kind?: 'WORKLOG';
      mentions?: number[];
      files?: File[];
    } = {},
  ) {
    const { files = [], ...details } = options;
    return this.http.post<ApiResponse<TicketComment>>(
      '/api/v1/tickets/' + id + '/comments',
      this.commentPayload({ body, internal, ...details }, files),
    );
  }

  supplement(id: number, version: number, body: string, files: File[]) {
    const data = new FormData();
    data.append('ticket', JSON.stringify({ body, version }));
    for (const file of files) data.append('attachments', file, file.name);
    return this.http.post<ApiResponse<TicketComment>>(
      '/api/v1/tickets/' + id + '/supplement',
      data,
    );
  }

  feedback(id: number, helpful: boolean, note: string, rating?: number) {
    return this.http.post('/api/v1/tickets/' + id + '/feedback', {
      helpful,
      note,
      ...(rating ? { rating } : {}),
    });
  }

  archiveTickets(ids: number[]) {
    return this.http.post<ApiResponse<{ count: number }>>('/api/v1/tickets/archive', { ids });
  }

  routingOptions(categoryId: number, ticketId?: number) {
    return this.http.get<ApiResponse<RoutingOptions>>(
      ticketId
        ? '/api/v1/tickets/' + ticketId + '/routing-options'
        : '/api/v1/tickets/routing-options',
      { params: { categoryId } },
    );
  }

  handlingUnits() {
    return this.http.get<ApiResponse<{ id: number; name: string }[]>>(
      '/api/v1/tickets/handling-units',
    );
  }

  assignableTechnicians(categoryId: number, ticketId?: number) {
    return this.http.get<ApiResponse<TechnicianOption[]>>(
      ticketId ? '/api/v1/tickets/' + ticketId + '/assignee' : '/api/v1/tickets/technicians',
      {
        params: { categoryId },
      },
    );
  }

  batchTickets(
    selection: { id: number; version: number }[],
    update: { assigneeId: number } | { targetId: number },
  ) {
    return this.http.post<ApiResponse<{ count: number }>>('/api/v1/tickets/batch', {
      selection,
      update,
    });
  }

  find(resource: Resource, id: string) {
    return this.http.get<ApiResponse<Row & TicketDetails>>(
      '/api/v1/' + resource + '/' + encodeURIComponent(id),
    );
  }

  save(
    resource: Resource,
    id: number | null,
    input: Record<string, Value>,
    files: File[] = [],
    removed: string[] = [],
  ) {
    let body: Record<string, Value> | FormData = input;
    if (files.length || removed.length) {
      const form = new FormData();
      form.append(
        'ticket',
        JSON.stringify(removed.length ? { ...input, removeAttachments: removed } : input),
      );
      for (const file of files) form.append('attachments', file);
      body = form;
    }
    const url = '/api/v1/' + resource;
    return id === null
      ? this.http.post<ApiResponse<Row>>(url, body)
      : this.http.patch<ApiResponse<Row>>(url + '/' + id, body);
  }
}
