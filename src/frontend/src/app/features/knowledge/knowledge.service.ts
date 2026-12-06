import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { ApiResponse } from '../../core/http/api-response';
import { silentRequest } from '../../core/http/network-progress';

export type ArticleType = 'FAQ' | 'GUIDE' | 'PROCEDURE' | 'ANNOUNCEMENT';
export type ContentBase = Exclude<ArticleType, 'FAQ'>;
export interface ContentType {
  id: number;
  name: string;
  baseType: ContentBase;
  seedKey?: ContentBase | null;
  isActive: boolean;
}
export interface FaqTopic {
  id: number;
  code: string;
  name: string;
  count: number;
  categoryIds: number[];
  articles: Pick<Article, 'id' | 'title' | 'contentType' | 'slug' | 'errorCode'>[];
}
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
  contentTypeId?: number | null;
  contentTypeName?: string | null;
  incidentUntil?: string | null;
  faqPinned?: boolean;
  slug?: string | null;
  errorCode?: string | null;
  source?: string | null;
  authorId: number | null;
  authorName: string | null;
  authorHasAvatar?: boolean;
  hasCover?: boolean;
  coverImage?: string | null;
  shortSummary?: string;
  featured?: boolean;
  relatedGuideId?: number | null;
  relatedGuideTitle?: string | null;
  relatedGuideType?: ArticleType | null;
  faqOrder?: number;
  tags?: string[];
  sourceArticleId: number | null;
  canEdit: boolean;
  id: number;
  title: string;
  category: string | null;
  categoryId: number | null;
  visibility: 'PUBLIC' | 'INTERNAL';
  updatedAt: string;
  publishedAt?: string | null;
  priority?: string | null;
  excerpt?: string;
  readMinutes?: number;
  body?: string;
  images?: ArticleImage[] | null;
}

export function articlePath(article: Pick<Article, 'id' | 'title' | 'contentType' | 'slug'>) {
  const slug = article.slug || (article.title
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('đ', 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 80)
    .replace(/^-+|-+$/g, ''));
  return (
    '/help-center/' +
    (article.contentType === 'FAQ' ? 'faq' : 'guides') +
    '/' +
    article.id +
    (slug ? '-' + slug : '')
  );
}

export type LinkedGuideType = Exclude<ArticleType, 'FAQ'> | 'NONE';
export type ArticleSort = 'newest' | 'most_viewed' | 'most_helpful';
export type ArticleScope = 'published' | 'mine' | 'review';

export interface ArticleImage {
  id: string;
  src: string;
}
export type ArticleForm = Pick<Article, 'title' | 'categoryId' | 'visibility'> & {
  contentType?: ArticleType;
  contentTypeId?: number | null;
  incidentUntil?: string | null;
  coverImage?: string | null;
  shortSummary?: string;
  featured?: boolean;
  source?: string | null;
  relatedGuideId?: number | null;
  faqOrder?: number;
  tags?: string[];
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
      contentTypeId = null,
      linkedGuideType,
      limit = 20,
      page,
      pageSize,
      batchOffset,
      visibility,
      sort,
      scope,
      type,
      suggestion = false,
    }: {
      publicOnly?: boolean;
      categoryId?: number | null;
      before?: number | null;
      contentTypeId?: number | null;
      linkedGuideType?: LinkedGuideType | null;
      limit?: number;
      page?: number;
      pageSize?: number;
      batchOffset?: number;
      visibility?: Article['visibility'];
      sort?: ArticleSort;
      scope?: ArticleScope;
      type?: ArticleType | 'BLOG';
      suggestion?: boolean;
    } = {},
  ) {
    let params = new HttpParams().set('search', q.trim().slice(0, 200)).set('limit', limit);
    if (contentTypeId) params = params.set('content_type_id', contentTypeId);
    if (linkedGuideType) params = params.set('linked_guide_type', linkedGuideType);
    if (type) params = params.set('type', type);
    if (suggestion) params = params.set('suggestion', 'true');
    if (publicOnly) params = params.set('publicOnly', 'true');
    if (categoryId) params = params.set('category_id', categoryId);
    if (before) params = params.set('before', before);
    if (page) params = params.set('page', page);
    if (pageSize !== undefined) params = params.set('page_size', pageSize);
    if (batchOffset !== undefined) params = params.set('batch_offset', batchOffset);
    if (visibility) params = params.set('visibility', visibility);
    if (sort) params = params.set('sort_by', sort);
    if (scope) params = params.set('scope', scope);
    return this.http.get<ApiResponse<Article[]>>(this.url, {
      params,
      context: new HttpContext().set(silentRequest, true),
    });
  }

  linkOptions(q: string, guidesOnly: boolean) {
    const params = new HttpParams().set('q', q.trim().slice(0, 200));
    return this.http.get<ApiResponse<Pick<Article, 'id' | 'title'>[]>>(this.url + '/link-options', {
      params: guidesOnly ? params.set('type', 'BLOG') : params,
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
    return this.http.get<ApiResponse<FaqTopic[]>>(this.url + '/public-topics');
  }
  incident() {
    return this.http.get<
      ApiResponse<Pick<
        Article,
        'id' | 'title' | 'contentType' | 'excerpt' | 'incidentUntil'
      > | null>
    >(this.url + '/incident');
  }
  faqPin(id: number, pinned: boolean) {
    return this.http.patch(this.url + '/' + id + '/faq-pin', { pinned });
  }
  contentTypes() {
    return this.http.get<ApiResponse<ContentType[]>>(this.url + '/content-types');
  }
  saveType(type: Omit<ContentType, 'id' | 'seedKey'>, id?: number) {
    const path = this.url + '/content-types';
    return id ? this.http.put(path + '/' + id, type) : this.http.post(path, type);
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
