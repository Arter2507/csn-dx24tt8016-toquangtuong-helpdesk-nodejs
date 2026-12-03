import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { ApiResponse } from '../../core/http/api-response';
import { silentRequest } from '../../core/http/network-progress';

export type ArticleType = 'FAQ' | 'GUIDE' | 'PROCEDURE' | 'ANNOUNCEMENT';
export type FeedbackReason = 'OUTDATED' | 'UNCLEAR' | 'STILL_FAILS';
export interface PrivateFeedback {
  userId: number;
  reason: FeedbackReason;
  body: string;
  updatedAt: string;
}

export type ArticleStatus = 'DRAFT' | 'PENDING_REVIEW' | 'PUBLISHED';
export interface ArticleActivity {
  views: number;
  helpfulPercent: number | null;
  helpfulCount: number;
  unhelpfulCount: number;
}

export interface Article extends ArticleActivity {
  status: ArticleStatus;
  contentType: ArticleType;
  authorId: number | null;
  authorName: string | null;
  authorHasAvatar?: boolean;
  sourceArticleId: number | null;
  canEdit: boolean;
  id: number;
  title: string;
  category: string | null;
  categoryId: number | null;
  visibility: 'PUBLIC' | 'INTERNAL';
  updatedAt: string;
  excerpt?: string;
  readMinutes?: number;
  body?: string;
  images?: ArticleImage[] | null;
}

export type ArticleSort = 'newest' | 'most_viewed' | 'most_helpful';
export type ArticleScope = 'published' | 'mine' | 'review';

export interface ArticleImage {
  id: string;
  src: string;
}
export type ArticleForm = Pick<Article, 'title' | 'categoryId' | 'visibility'> & {
  contentType?: ArticleType;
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
      page,
      visibility,
      sort,
      scope,
      type,
      suggestion = false,
    }: {
      publicOnly?: boolean;
      categoryId?: number | null;
      before?: number | null;
      limit?: number;
      page?: number;
      visibility?: Article['visibility'];
      sort?: ArticleSort;
      scope?: ArticleScope;
      type?: ArticleType | 'BLOG';
      suggestion?: boolean;
    } = {},
  ) {
    let params = new HttpParams().set('search', q.trim().slice(0, 200)).set('limit', limit);
    if (type) params = params.set('type', type);
    if (suggestion) params = params.set('suggestion', 'true');
    if (publicOnly) params = params.set('publicOnly', 'true');
    if (categoryId) params = params.set('category_id', categoryId);
    if (before) params = params.set('before', before);
    if (page) params = params.set('page', page);
    if (visibility) params = params.set('visibility', visibility);
    if (sort) params = params.set('sort_by', sort);
    if (scope) params = params.set('scope', scope);
    return this.http.get<ApiResponse<Article[]>>(this.url, {
      params,
      context: new HttpContext().set(silentRequest, true),
    });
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
  sendFeedback(id: number, reason: FeedbackReason, body: string) {
    return this.http.post(this.url + '/' + id + '/feedback', { reason, body });
  }
  privateFeedback(id: number) {
    return this.http.get<ApiResponse<PrivateFeedback[]>>(this.url + '/' + id + '/feedback');
  }
  review(id: number, action: 'approve' | 'return') {
    return this.http.post<ApiResponse<{ id: number }>>(this.url + '/' + id + '/review', { action });
  }
  share(id: number, ticketId: number) {
    return this.http.post(this.url + '/' + id + '/share', { ticketId });
  }
  publicTopics() {
    return this.http.get<ApiResponse<{ id: number; code: string; count: number }[]>>(
      this.url + '/public-topics',
    );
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
