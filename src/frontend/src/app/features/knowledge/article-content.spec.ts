import { TestBed } from '@angular/core/testing';
import { ArticleContent } from './article-content';

const id = 'a3ebfe1a-2f16-4f06-89c3-06216beee143';
const src =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jx1sAAAAASUVORK5CYII=';

function render(body: string) {
  const fixture = TestBed.createComponent(ArticleContent);
  fixture.componentRef.setInput('body', body);
  fixture.componentRef.setInput('images', [{ id, src }]);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('ArticleContent', () => {
  it('renders the old heading, inline markup and image references', () => {
    const article = render('## Kết nối\n- **Wi-Fi**\n![Hình minh họa](image:' + id + ')');
    expect(article.querySelector('h3')?.textContent).toBe('Kết nối');
    expect(article.querySelector('ul strong')?.textContent).toBe('Wi-Fi');
    expect(article.querySelector('img')?.getAttribute('src')).toBe(src);
    expect(article.querySelector('img')?.getAttribute('alt')).toBe('Hình minh họa');
  });

  it('keeps rich formatting while rejecting unapproved markup and media', () => {
    const article = render(
      '<!--kb-rich-v1-->' +
        '<p class="article-align-center" id="unexpected"><u>Hướng dẫn</u></p>' +
        '<a href="javascript:alert(1)">Liên kết lỗi</a><a href="/help-center/faq">FAQ</a>' +
        '<script>unsafe</script><img src="https://example.test/tracking.png">' +
        '<img src="image:' +
        id +
        '" srcset="https://example.test/tracking.png 1x" onerror="unsafe()">',
    );
    expect(article.querySelector('.article-align-center u')?.textContent).toBe('Hướng dẫn');
    expect(article.querySelector('#unexpected, script, [onerror], [srcset]')).toBeNull();
    expect(article.querySelectorAll('img')).toHaveLength(1);
    expect(article.querySelector('img')?.getAttribute('src')).toBe(src);
    expect(article.querySelector('a')?.hasAttribute('href')).toBe(false);
    expect(article.querySelector('a[href="/help-center/faq"]')).not.toBeNull();
  });
});
