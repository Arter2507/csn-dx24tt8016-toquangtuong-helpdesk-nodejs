import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { CategoriesPage } from './categories-page';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { vi } from 'vitest';
describe('CategoriesPage', () => {
  it('opens a category edit URL and loads its parent choices', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    const navigation = RouterTestingHarness.create('/categories/3/edit');
    const http = TestBed.inject(HttpTestingController);
    await vi.waitFor(() =>
      http.expectOne('/api/v1/auth/mode').flush({
        success: true,
        data: 'mysql',
        meta: null,
      }),
    );
    await vi.waitFor(() =>
      http.expectOne('/api/v1/auth/me').flush({
        success: true,
        data: {
          id: 1, fullName: 'Category reviewer', role: 'USER', roleCodes: ['USER'],
          status: 'ACTIVE', organizationId: 1, accessRoleId: 1, permissions: ['category:manage'],
        },
        meta: null,
      }),
    );
    await vi.waitFor(() => {
      const stylesheet = document.head.querySelector('link[href$="management-surfaces.css"]');
      expect(stylesheet).not.toBeNull();
      stylesheet?.dispatchEvent(new Event('load'));
    });
    const harness = await navigation;
    http
      .expectOne((req) => req.url === '/api/v1/categories')
      .flush({ success: true, data: [], meta: null });
    http.expectOne('/api/v1/categories/3').flush({
      success: true,
      data: { id: 3, code: 'NETWORK', name: 'Mạng', isActive: true },
      meta: null,
    });
    for (const request of http.match('/api/v1/categories/3/usage'))
      request.flush({ success: true, data: {}, meta: null });
    for (const request of http.match((req) => req.url === '/api/v1/notifications'))
      request.flush({ success: true, data: [], meta: null });
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(
      harness.routeNativeElement?.querySelector<HTMLInputElement>('input[name="name"]')?.value,
    ).toBe('Mạng');
    http.verify();
  });

  it('loads categories from the API', async () => {
    TestBed.configureTestingModule({
      imports: [CategoriesPage],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(CategoriesPage);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const requests = http.match((req) => req.url === '/api/v1/categories');
    expect(requests).toHaveLength(2);
    for (const request of requests)
      request.flush({
        success: true,
        data: [{ id: 1, code: 'NETWORK', name: 'Mạng', isActive: true }],
        meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
      });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Mạng');
    http.verify();
  });
});
