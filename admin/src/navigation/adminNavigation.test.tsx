import { describe, expect, it } from 'vitest';
import en from '../locales/en.json';
import vi from '../locales/vi.json';
import {
  ADMIN_NAV_GROUPS,
  getVisibleNavigation,
  isCoreAdminRole,
  canAccessOrders,
  canAccessReviews,
  canAccessCatalogue,
  canAccessDashboard,
  canAccessFinance,
  AdminNavGroup,
} from './adminNavigation';
import { abilitiesFor } from '../test-fixtures/roleAbilities';
import { can } from '../lib/permissions';

describe('admin navigation semantic authorization', () => {
  it('correctly identifies core admin roles', () => {
    expect(isCoreAdminRole(['super_admin'])).toBe(true);
    expect(isCoreAdminRole(['admin'])).toBe(true);
    expect(isCoreAdminRole(['staff'])).toBe(true);
    expect(isCoreAdminRole(['Product Manager'])).toBe(false);
    expect(isCoreAdminRole(['Order Manager'])).toBe(false);
    expect(isCoreAdminRole(['Support'])).toBe(false);
    expect(isCoreAdminRole([])).toBe(false);
  });

  it('correctly checks ability capability predicates', () => {
    // Orders / Return Requests
    expect(canAccessOrders(abilitiesFor(['admin']))).toBe(true);
    expect(canAccessOrders(abilitiesFor(['Order Manager']))).toBe(true);
    expect(canAccessOrders(abilitiesFor(['Support']))).toBe(true);
    expect(canAccessOrders(abilitiesFor(['Product Manager']))).toBe(false);

    // Reviews
    expect(canAccessReviews(abilitiesFor(['admin']))).toBe(true);
    expect(canAccessReviews(abilitiesFor(['Support']))).toBe(true);
    expect(canAccessReviews(abilitiesFor(['Product Manager']))).toBe(true);
    expect(canAccessReviews(abilitiesFor(['Order Manager']))).toBe(false);

    // Catalogue
    expect(canAccessCatalogue(abilitiesFor(['admin']))).toBe(true);
    expect(canAccessCatalogue(abilitiesFor(['Product Manager']))).toBe(true);
    expect(canAccessCatalogue(abilitiesFor(['Order Manager']))).toBe(false);
    expect(canAccessCatalogue(abilitiesFor(['Support']))).toBe(false);

    // Dashboard & Finance
    expect(canAccessDashboard(abilitiesFor(['admin']))).toBe(true);
    expect(canAccessDashboard(abilitiesFor(['Order Manager']))).toBe(true);
    expect(canAccessDashboard(abilitiesFor(['Support']))).toBe(true);
    expect(canAccessDashboard(abilitiesFor(['Product Manager']))).toBe(false);

    expect(canAccessFinance(abilitiesFor(['admin']))).toBe(true);
    expect(canAccessFinance(abilitiesFor(['staff']))).toBe(true);
    expect(canAccessFinance(abilitiesFor(['Order Manager']))).toBe(false);
    expect(canAccessFinance(abilitiesFor(['Product Manager']))).toBe(false);
  });

  it('exposes all groups and all items to core admin', () => {
    const groups = getVisibleNavigation(abilitiesFor(['admin']));
    expect(groups.map((g) => g.key)).toEqual(['dashboard', 'sales', 'finance', 'catalogue', 'content', 'affiliate', 'system']);

    const dashboardItems = groups.find((g) => g.key === 'dashboard')?.items.map((i) => i.path);
    expect(dashboardItems).toEqual(['/dashboard/sales', '/dashboard/conversion']);

    const salesItems = groups.find((g) => g.key === 'sales')?.items.map((i) => i.path);
    expect(salesItems).toEqual([
      '/orders',
      '/return-requests',
      '/reviews',
      '/customers',
      '/shipping',
      '/discounts',
    ]);

    const contentItems = groups.find((g) => g.key === 'content')?.items.map((i) => i.path);
    expect(contentItems).toEqual([
      '/blog-categories',
      '/posts',
      '/pinterest-pins',
      '/instagram-posts',
      '/comments',
      '/tags',
      '/seo-social',
      '/legal-policies',
    ]);

    const catalogueItems = groups.find((g) => g.key === 'catalogue')?.items.map((i) => i.path);
    expect(catalogueItems).toEqual([
      '/products',
      '/product-types',
      '/custom-fields',
      '/brands',
      '/collection-groups',
      '/breeds',
      '/solutions',
    ]);

    const financeItems = groups.find((g) => g.key === 'finance')?.items.map((i) => i.path);
    expect(financeItems).toEqual(['/goals', '/finance/payment-methods']);

    const affiliateItems = groups.find((g) => g.key === 'affiliate')?.items.map((i) => i.path);
    expect(affiliateItems).toEqual(['/affiliate/reports', '/affiliate/networks']);

    const system = groups.find((g) => g.key === 'system');
    const systemItems = system?.items.map((i) => i.path);
    expect(systemItems).toEqual(['/system/users', '/system/roles', '/system/media', '/system/activity-logs', '/system/settings']);
    expect(system?.items.find((item) => item.path === '/system/settings')?.fallbackLabel).toBe('');
  });

  it('exposes dashboard and orders to Order Manager', () => {
    const groups = getVisibleNavigation(abilitiesFor(['Order Manager']));
    expect(groups.map((g) => g.key)).toEqual(['dashboard', 'sales']);

    expect(groups[0].items.map((i) => i.path)).toEqual(['/dashboard/sales', '/dashboard/conversion']);
    expect(groups[1].items.map((i) => i.path)).toEqual(['/orders', '/return-requests']);
  });

  it('exposes dashboard, orders, return requests, and reviews to Support', () => {
    const groups = getVisibleNavigation(abilitiesFor(['Support']));
    expect(groups.map((g) => g.key)).toEqual(['dashboard', 'sales']);

    expect(groups[0].items.map((i) => i.path)).toEqual(['/dashboard/sales', '/dashboard/conversion']);
    expect(groups[1].items.map((i) => i.path)).toEqual(['/orders', '/return-requests', '/reviews']);
  });

  it('exposes reviews and full catalogue to Product Manager without content or orders', () => {
    const groups = getVisibleNavigation(abilitiesFor(['Product Manager']));
    expect(groups.map((g) => g.key)).toEqual(['sales', 'catalogue']);

    const salesItems = groups.find((g) => g.key === 'sales')?.items.map((i) => i.path);
    expect(salesItems).toEqual(['/reviews']);

    const catalogueItems = groups.find((g) => g.key === 'catalogue')?.items.map((i) => i.path);
    expect(catalogueItems).toEqual([
      '/products',
      '/product-types',
      '/custom-fields',
      '/brands',
      '/collection-groups',
      '/breeds',
      '/solutions',
    ]);
  });

  it('shows a Content Writer only the content group, with posts, tags and categories but not comments, pages or SEO', () => {
    const groups = getVisibleNavigation(abilitiesFor(['Content Writer']));
    expect(groups.map((g) => g.key)).toEqual(['content']);

    const paths = groups[0].items.map((i) => i.path);
    expect(paths).toEqual(expect.arrayContaining(['/posts', '/tags', '/blog-categories']));
    for (const hidden of ['/comments', '/pages', '/seo-social']) expect(paths).not.toContain(hidden);
  });

  it('shows Pinterest Pins to the core admin roles only', () => {
    const pathsFor = (role: string) => getVisibleNavigation(abilitiesFor([role])).flatMap((group) => group.items.map((item) => item.path));

    for (const role of ['super_admin', 'admin', 'staff']) expect(pathsFor(role)).toContain('/pinterest-pins');
    for (const role of ['Content Writer', 'Product Manager', 'Order Manager', 'Support']) expect(pathsFor(role)).not.toContain('/pinterest-pins');
  });

  it('shows Instagram Posts right below Pinterest Pins, to the core admin roles only', () => {
    const pathsFor = (role: string) => getVisibleNavigation(abilitiesFor([role])).flatMap((group) => group.items.map((item) => item.path));

    for (const role of ['super_admin', 'admin', 'staff']) {
      const paths = pathsFor(role);
      expect(paths).toContain('/instagram-posts');
      expect(paths.indexOf('/instagram-posts')).toBe(paths.indexOf('/pinterest-pins') + 1);
    }
    for (const role of ['Content Writer', 'Product Manager', 'Order Manager', 'Support']) expect(pathsFor(role)).not.toContain('/instagram-posts');
  });

  it('labels Instagram Posts in English and Vietnamese', () => {
    const item = ADMIN_NAV_GROUPS.flatMap((group) => group.items).find((candidate) => candidate.path === '/instagram-posts');

    expect(item?.labelKey).toBe('nav.instagram_posts');
    expect((en as Record<string, string>)['nav.instagram_posts']).toBe('Instagram Posts');
    expect((vi as Record<string, string>)['nav.instagram_posts']).toBe('Instagram Posts');
  });

  it('labels Pinterest Pins in English and Vietnamese', () => {
    const item = ADMIN_NAV_GROUPS.flatMap((group) => group.items).find((candidate) => candidate.path === '/pinterest-pins');

    expect(item?.labelKey).toBe('nav.pinterest_pins');
    expect((en as Record<string, string>)['nav.pinterest_pins']).toBe('Pinterest Pins');
    expect((vi as Record<string, string>)['nav.pinterest_pins']).toBe('Pinterest Pins');
  });

  it('returns empty array for unknown or unauthorized roles', () => {
    expect(getVisibleNavigation(abilitiesFor(['guest']))).toEqual([]);
    expect(getVisibleNavigation(abilitiesFor([]))).toEqual([]);
  });

  it('provides complete bilingual Payment Methods copy', () => {
    const requiredKeys = [
      'nav.payment_methods',
      'payment_methods.title',
      'payment_methods.subtitle',
      'payment_methods.gateway',
      'payment_methods.gateways.stripe',
      'payment_methods.gateways.paypal',
      'payment_methods.gateways.airwallex',
      'payment_methods.gateways.payoneer',
      'payment_methods.fields.stripe_key',
      'payment_methods.fields.stripe_secret',
      'payment_methods.fields.stripe_webhook_secret',
      'payment_methods.fields.paypal_client_id',
      'payment_methods.fields.paypal_client_secret',
      'payment_methods.fields.paypal_webhook_id',
      'payment_methods.fields.airwallex_client_id',
      'payment_methods.fields.airwallex_api_key',
      'payment_methods.fields.airwallex_webhook_secret',
      'payment_methods.fields.payoneer_merchant_code',
      'payment_methods.fields.payoneer_api_key',
      'payment_methods.fields.payoneer_api_secret',
      'payment_methods.fields.payoneer_webhook_secret',
      'payment_methods.mode',
      'payment_methods.modes.test',
      'payment_methods.modes.sandbox',
      'payment_methods.modes.live',
      'payment_methods.configured',
      'payment_methods.not_configured',
      'payment_methods.source.database',
      'payment_methods.source.environment',
      'payment_methods.source.mixed',
      'payment_methods.source.none',
      'payment_methods.hints.configured_database',
      'payment_methods.hints.configured_environment',
      'payment_methods.hints.not_configured',
      'payment_methods.webhook_url',
      'payment_methods.copy_webhook_url',
      'payment_methods.webhook_copied',
      'payment_methods.webhook_copy_error',
      'payment_methods.test',
      'payment_methods.testing',
      'payment_methods.test_success',
      'payment_methods.save',
      'payment_methods.saving',
      'payment_methods.save_success',
      'payment_methods.remove_override',
      'payment_methods.undo_remove_override',
      'payment_methods.override_marked_for_removal',
      'payment_methods.show_candidate_credential',
      'payment_methods.hide_candidate_credential',
      'payment_methods.clear_confirmation',
      'payment_methods.loading',
      'payment_methods.error',
      'payment_methods.empty',
      'payment_methods.errors.test_failed',
      'payment_methods.errors.save_failed',
      'payment_methods.errors.provider_rejected',
      'payment_methods.errors.provider_unavailable',
      'payment_methods.payoneer_test_limitation',
    ];

    for (const locale of [en, vi]) {
      for (const key of requiredKeys) expect(locale[key as keyof typeof locale]).toBeTruthy();
    }
    expect(vi['payment_methods.clear_confirmation']).toBe('Xóa giá trị ghi đè trong cơ sở dữ liệu — trường này sẽ quay về cấu hình môi trường nếu có. Thao tác này không xóa hoặc vô hiệu hóa giá trị môi trường.');
  });

  it('proves inserting or reordering groups does not alter role permissions', () => {
    // Simulate inserting a new group at beginning or middle
    const dummyNewGroup: AdminNavGroup = {
      key: 'system',
      titleKey: 'sidebar.system',
      fallbackTitle: 'SYSTEM',
      canAccess: (abilities) => can(abilities, 'view_general_settings'),
      items: [
        {
          key: 'settings',
          labelKey: 'settings.title',
          fallbackLabel: 'Settings',
          path: '/settings',
          canAccess: (abilities) => can(abilities, 'view_general_settings'),
          icon: null,
        },
      ],
    };

    const reorderedGroups = [dummyNewGroup, ...ADMIN_NAV_GROUPS];
    const orderManagerAbilities = abilitiesFor(['Order Manager']);

    // Order Manager still only gets dashboard & sales groups regardless of array index
    const visibleForOrderManager = reorderedGroups
      .filter((g) => !g.canAccess || g.canAccess(orderManagerAbilities))
      .map((g) => ({
        ...g,
        items: g.items.filter((i) => i.canAccess(orderManagerAbilities)),
      }))
      .filter((g) => g.items.length > 0);

    expect(visibleForOrderManager.map((g) => g.key)).toEqual(['dashboard', 'sales']);
    expect(visibleForOrderManager[0].items.map((i) => i.path)).toEqual(['/dashboard/sales', '/dashboard/conversion']);
    expect(visibleForOrderManager[1].items.map((i) => i.path)).toEqual(['/orders', '/return-requests']);
  });
});
