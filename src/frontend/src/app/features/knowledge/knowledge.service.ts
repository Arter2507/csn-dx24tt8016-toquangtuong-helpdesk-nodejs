import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { EMPTY, expand, map, reduce } from 'rxjs';
import { ApiResponse } from '../../core/http/api-response';
import { silentRequest } from '../../core/http/network-progress';

export type ArticleStatus = 'DRAFT' | 'PENDING_REVIEW' | 'PUBLISHED';
export interface ArticleActivity {
  views: number;
  helpfulPercent: number | null;
}

export interface Article extends ArticleActivity {
  status: ArticleStatus;
  authorId: number | null;
  sourceArticleId: number | null;
  canEdit: boolean;
  id: number;
  title: string;
  category: string | null;
  categoryId: number | null;
  visibility: 'PUBLIC' | 'INTERNAL';
  updatedAt: string;
  excerpt?: string;
  body?: string;
  images?: ArticleImage[] | null;
}

export interface ArticleImage {
  id: string;
  src: string;
}
export type ArticleForm = Pick<Article, 'title' | 'categoryId' | 'visibility'> & {
  body: string;
  images: ArticleImage[];
};

@Injectable({ providedIn: 'root' })
export class KnowledgeService {
  private readonly http = inject(HttpClient);
  private readonly url = '/api/v1/knowledge';

  list(
    q: string,
    {
      publicOnly = false,
      categoryId = null,
      before = null,
      limit = 20,
    }: {
      publicOnly?: boolean;
      categoryId?: number | null;
      before?: number | null;
      limit?: number;
    } = {},
  ) {
    let params = new HttpParams().set('q', q.trim().slice(0, 200)).set('limit', limit);
    if (publicOnly) params = params.set('publicOnly', 'true');
    if (categoryId) params = params.set('categoryId', categoryId);
    if (before) params = params.set('before', before);
    return this.http.get<ApiResponse<Article[]>>(this.url, {
      params,
      context: new HttpContext().set(silentRequest, true),
    });
  }

  listAll(q: string, publicOnly: boolean) {
    const load = (before: number | null) => this.list(q, { publicOnly, before, limit: 30 });
    return load(null).pipe(
      expand(({ data }) => (data.length === 30 ? load(data.at(-1)!.id) : EMPTY)),
      map(({ data }) => data),
      reduce((all, page) => all.concat(page), [] as Article[]),
    );
  }
  fromTicket(id: number) {
    return this.http.get<ApiResponse<ArticleForm>>(this.url + '/from-ticket/' + id);
  }
  activity(id: number, helpful?: boolean) {
    return this.http.post<ApiResponse<ArticleActivity>>(
      this.url + '/' + id + '/activity',
      helpful === undefined ? {} : { helpful },
      { context: new HttpContext().set(silentRequest, true) },
    );
  }
  review(id: number, action: 'approve' | 'return') {
    return this.http.post<ApiResponse<{ id: number }>>(this.url + '/' + id + '/review', { action });
  }
  share(id: number, ticketId: number) {
    return this.http.post(this.url + '/' + id + '/share', { ticketId });
  }
  categories() {
    return this.http.get<ApiResponse<{ id: number; name: string }[]>>(this.url + '/categories');
  }

  find(id: string, publicOnly = false) {
    const params = publicOnly ? new HttpParams().set('publicOnly', 'true') : undefined;
    return this.http.get<ApiResponse<Article>>(this.url + '/' + encodeURIComponent(id), { params });
  }

  save(form: ArticleForm, id?: number, status?: ArticleStatus) {
    const body = { ...form, status };
    return id
      ? this.http.put<ApiResponse<{ id: number }>>(this.url + '/' + id, body)
      : this.http.post<ApiResponse<{ id: number }>>(this.url, body);
  }

  archive(id: number) {
    return this.http.delete(this.url + '/' + id);
  }
}
