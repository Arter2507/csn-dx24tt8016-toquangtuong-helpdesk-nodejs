import { SecurityContext } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import type { ArticleImage } from './knowledge.service';

const richMarker = '<!--kb-rich-v1-->';
const imageMarker = 'image:';
const imageSrc = /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const articleTags = new Set([
  'a',
  'b',
  'blockquote',
  'br',
  'code',
  'em',
  'h2',
  'h3',
  'h4',
  'hr',
  'i',
  'img',
  'li',
  'ol',
  'p',
  'pre',
  's',
  'strike',
  'strong',
  'u',
  'ul',
]);
const discardTags = new Set([
  'audio',
  'iframe',
  'object',
  'script',
  'style',
  'svg',
  'template',
  'video',
]);
const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (symbol) => entities[symbol]);

export const validArticleLink = (url: string) =>
  /^(?:https?:\/\/[^\s/]+|mailto:[^\s@]+@[^\s@]+|\/(?![\/\\]))/i.test(url) &&
  !/[\p{Cc}\\]/u.test(url);

function legacyHtml(body: string): string {
  let html = '';
  let list = '';
  for (const line of body.split(/\r?\n/)) {
    const item = /^(?:[-*] |\d+\. )/.exec(line);
    const next = item ? (/^\d/.test(line) ? 'ol' : 'ul') : '';
    if (next !== list) {
      if (list) html += '</' + list + '>';
      if (next) html += '<' + next + '>';
      list = next;
    }
    if (!line) continue;

    const image = /^!\[([^\]]*)\]\(image:([\da-f-]{36})\)$/i.exec(line.trim());
    if (image) {
      html += '<img src="' + imageMarker + image[2] + '" alt="' + escapeHtml(image[1]) + '">';
      continue;
    }
    const tag = item ? 'li' : line.startsWith('## ') ? 'h3' : 'p';
    const text = line.slice(item?.[0].length ?? (tag === 'h3' ? 3 : 0));
    const formatted = escapeHtml(text).replace(/\*\*([^*]+)\*\*|\*([^*]+)\*/g, (_, bold, italic) =>
      bold ? '<strong>' + bold + '</strong>' : '<em>' + italic + '</em>',
    );
    html += '<' + tag + '>' + formatted + '</' + tag + '>';
  }
  return html + (list ? '</' + list + '>' : '');
}

export function sanitizeArticleHtml(html: string, images: ArticleImage[], sanitizer: DomSanitizer) {
  const fragment = document.createElement('template');
  // Template contents remain inert while image and link references are checked.
  fragment.innerHTML = html;
  const sources = new Map(images.map(({ id, src }) => [imageMarker + id, src]));
  for (const element of fragment.content.querySelectorAll('*')) {
    const tag = element.localName;
    if (discardTags.has(tag)) element.remove();
    else if (!articleTags.has(tag)) element.replaceWith(...element.childNodes);
    else cleanArticleElement(element, tag, sources);
  }
  return sanitizer.sanitize(SecurityContext.HTML, fragment.innerHTML) ?? '';
}

function cleanArticleElement(element: Element, tag: string, sources: Map<string, string>) {
  const attrs = new Map(Array.from(element.attributes, ({ name, value }) => [name, value]));
  for (const name of attrs.keys()) element.removeAttribute(name);
  if (tag === 'img') {
    const src = sources.get(attrs.get('src') ?? '');
    if (!src || !imageSrc.test(src)) {
      element.remove();
      return;
    }
    element.setAttribute('src', src);
    element.setAttribute('alt', (attrs.get('alt') ?? '').slice(0, 180));
    element.setAttribute('loading', 'lazy');
    for (const name of ['width', 'height']) {
      const size = attrs.get(name) ?? '';
      if (/^\d+$/.test(size) && Number(size) > 0 && Number(size) <= 4096) {
        element.setAttribute(name, size);
      }
    }
  } else if (tag === 'a') {
    const href = attrs.get('href') ?? '';
    if (validArticleLink(href)) element.setAttribute('href', href);
    element.setAttribute('rel', 'noopener noreferrer');
  } else if (['p', 'h2', 'h3', 'h4'].includes(tag)) {
    const alignment = /\barticle-align-(left|center|right)\b/.exec(attrs.get('class') ?? '');
    if (alignment) element.setAttribute('class', alignment[0]);
  } else if (tag === 'ol') {
    const start = attrs.get('start') ?? '';
    if (/^\d{1,4}$/.test(start)) element.setAttribute('start', start);
  }
}

export function articleHtml(body: string, images: ArticleImage[], sanitizer: DomSanitizer) {
  const html = body.startsWith(richMarker) ? body.slice(richMarker.length) : legacyHtml(body);
  return sanitizeArticleHtml(html, images, sanitizer);
}

export function articleDocument(html: string, availableImages: Map<string, ArticleImage>) {
  const fragment = document.createElement('template');
  fragment.innerHTML = html;
  const used = new Map<string, ArticleImage>();
  for (const node of fragment.content.querySelectorAll('img')) {
    const image = availableImages.get(node.getAttribute('src') ?? '');
    if (!image) {
      node.remove();
      continue;
    }
    node.setAttribute('src', imageMarker + image.id);
    used.set(image.id, image);
  }
  const body =
    used.size || fragment.content.textContent?.trim() ? richMarker + fragment.innerHTML : '';
  return { body, images: [...used.values()] };
}
