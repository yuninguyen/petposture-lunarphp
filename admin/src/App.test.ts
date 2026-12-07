import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./features/orders/OrdersListPage', () => ({ OrdersListPage: () => createElement('div', null, 'Orders route') }));
vi.mock('./features/orders/OrderFormPage', () => ({ OrderFormPage: () => createElement('h1', null, 'orders.create_title') }));
vi.mock('./features/products/ProductsListPage', () => ({ ProductsListPage: () => createElement('div', null, 'Products route') }));
vi.mock('./features/shipping/ShippingMethodsPage', () => ({ ShippingMethodsPage: () => createElement('div', null, 'Shipping route') }));
vi.mock('./features/reviews/ReviewsPage', () => ({ ReviewsPage: ({ canDelete }: { canDelete: boolean }) => createElement('div', null, `Reviews route delete=${canDelete}`) }));
vi.mock('./features/customers/CustomersListPage', () => ({ CustomersListPage: () => createElement('div', null, 'Customers route') }));
vi.mock('./features/customers/CustomerDetailPage', () => ({ CustomerDetailPage: () => createElement('div', null, 'Customer detail route') }));
vi.mock('./features/discounts/DiscountsListPage', () => ({ DiscountsListPage: () => createElement('div', null, 'Discounts route') }));
vi.mock('./features/discounts/DiscountFormPage', () => ({ DiscountFormPage: () => createElement('div', null, 'Discount form route') }));
vi.mock('./features/dashboard/SalesPage', () => ({ SalesPage: () => createElement('div', null, 'Sales dashboard route') }));
vi.mock('./features/dashboard/ConversionPage', () => ({ ConversionPage: () => createElement('div', null, 'Conversion dashboard route') }));
vi.mock('./features/finance/GoalsPage', () => ({ GoalsPage: () => createElement('div', null, 'Goals route') }));
vi.mock('./features/payment-methods/PaymentMethodsPage', () => ({ PaymentMethodsPage: () => createElement('div', null, 'Payment methods route') }));
vi.mock('./features/profile/ProfilePage', () => ({ ProfilePage: () => createElement('div', null, 'Profile route') }));
vi.mock('./features/posts/PostsListPage', () => ({ PostsListPage: () => createElement('div', null, 'Posts route') }));
vi.mock('./features/posts/PostFormPage', () => ({ PostFormPage: () => createElement('div', null, 'Post form route') }));
vi.mock('./features/system-users/SystemUsersPage', () => ({ SystemUsersPage: () => createElement('div', null, 'System users route') }));
vi.mock('./features/system-media/MediaLibraryPage', () => ({ MediaLibraryPage: () => createElement('div', null, 'Media library route') }));
vi.mock('./features/system-roles/RolesPage', () => ({ RolesPage: () => createElement('div', null, 'Roles route') }));
vi.mock('./features/system-activity-logs/ActivityLogsPage', () => ({ ActivityLogsPage: () => createElement('div', null, 'Activity logs route') }));
vi.mock('./features/settings/SettingsPage', () => ({ SettingsPage: () => createElement('div', null, 'System settings route') }));
vi.mock('./features/affiliate-reports/AffiliateReportsPage', () => ({ AffiliateReportsPage: () => createElement('div', null, 'Affiliate reports route') }));
vi.mock('./features/affiliate-networks/AffiliateNetworksPage', () => ({ AffiliateNetworksPage: () => createElement('div', null, 'Affiliate networks route') }));
vi.mock('./features/pinterest-pins/PinterestPinsPage', () => ({ PinterestPinsPage: () => createElement('div', null, 'Pinterest pins route') }));
vi.mock('./features/instagram-posts/InstagramPostsPage', () => ({ InstagramPostsPage: () => createElement('div', null, 'Instagram posts route') }));
vi.mock('./features/pinterest-pins/PinterestCallbackPage', () => ({ PinterestCallbackPage: () => createElement('div', null, 'Pinterest callback route') }));

import { AppRoutes, canDeleteReviews, canManageCommerce, canManageCustomers, canManageDiscounts, canManageReviews, canManageShipping, canRefundOrders, getAdminHomeRoute, ADMIN_HOME_CANDIDATES, HomeRouteCandidate } from './App';
import { canAccessFinance } from './navigation/adminNavigation';
import { abilitiesFor } from './test-fixtures/roleAbilities';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function RouteProbe() {
  return createElement('output', { 'data-testid': 'route-path' }, useLocation().pathname);
}

function renderRoutes(userRoles: string[], path = '/shipping') {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(createElement(MemoryRouter, { initialEntries: [path] }, createElement(RouteProbe), createElement(AppRoutes, { userRoles, userAbilities: abilitiesFor(userRoles) }))));
  return { host, root };
}

describe('commerce admin role handling', () => {
  it('grants sales visibility to core admin, Order Manager, and Support only', () => {
    expect(canManageCommerce(abilitiesFor(['admin']))).toBe(true);
    expect(canManageCommerce(abilitiesFor(['Order Manager']))).toBe(true);
    expect(canManageCommerce(abilitiesFor(['Support']))).toBe(true);
    expect(canManageCommerce(abilitiesFor(['Product Manager']))).toBe(false);
  });

  it('uses orders as the Commerce-only home and excludes Support from refunds', () => {
    expect(getAdminHomeRoute(['Support'], abilitiesFor(['Support']))).toBe('/orders');
    expect(getAdminHomeRoute(['Order Manager'], abilitiesFor(['Order Manager']))).toBe('/orders');
    expect(canRefundOrders(abilitiesFor(['Support']))).toBe(false);
    expect(canRefundOrders(abilitiesFor(['Order Manager']))).toBe(true);
    expect(canRefundOrders(abilitiesFor(['staff']))).toBe(true);
  });

  it('allows Customers only for core administrators', async () => {
    for (const role of ['super_admin', 'admin', 'staff']) expect(canManageCustomers(abilitiesFor([role]))).toBe(true);
    for (const role of ['Support', 'Order Manager', 'Product Manager']) expect(canManageCustomers(abilitiesFor([role]))).toBe(false);

    const core = renderRoutes(['admin'], '/customers');
    await act(async () => await Promise.resolve());
    expect(core.host.textContent).toContain('Customers route');
    act(() => core.root.unmount());
    core.host.remove();
  });

  it.each([
    ['Support', ['Support'], 'Orders route'],
    ['Order Manager', ['Order Manager'], 'Orders route'],
    ['Product Manager', ['Product Manager'], 'Products route'],
  ])('renders the safe home fallback rather than Customers at /customers for %s', async (_role, userRoles, expectedRoute) => {
    const { host, root } = renderRoutes(userRoles, '/customers');
    await act(async () => await Promise.resolve());

    expect(host.textContent).toContain(expectedRoute);
    expect(host.textContent).not.toContain('Customers route');

    act(() => root.unmount());
    host.remove();
  });

  it.each([
    ['core administrator', ['admin'], 'Customer detail route'],
    ['Support', ['Support'], 'Orders route'],
    ['Order Manager', ['Order Manager'], 'Orders route'],
    ['Product Manager', ['Product Manager'], 'Products route'],
  ])('guards /customers/:id behind the existing Customers predicate for %s', async (_role, userRoles, expectedRoute) => {
    const { host, root } = renderRoutes(userRoles, '/customers/42');
    await act(async () => await Promise.resolve());

    expect(host.textContent).toContain(expectedRoute);
    if (expectedRoute !== 'Customer detail route') expect(host.textContent).not.toContain('Customer detail route');

    act(() => root.unmount());
    host.remove();
  });

  it.each(['super_admin', 'admin', 'staff'])('permits Discounts for core role %s', (role) => {
    expect(canManageDiscounts(abilitiesFor([role]))).toBe(true);
  });

  it.each([
    ['Support', ['Support'], 'Orders route'],
    ['Order Manager', ['Order Manager'], 'Orders route'],
    ['Product Manager', ['Product Manager'], 'Products route'],
  ])('uses the existing safe home fallback rather than Discounts for %s', async (_role, userRoles, expectedRoute) => {
    expect(canManageDiscounts(abilitiesFor(userRoles))).toBe(false);
    const { host, root } = renderRoutes(userRoles, '/discounts');
    await act(async () => await Promise.resolve());

    expect(host.textContent).toContain(expectedRoute);
    expect(host.textContent).not.toContain('Discounts route');

    act(() => root.unmount());
    host.remove();
  });

  it('renders the Discounts list route for core administrators', async () => {
    const { host, root } = renderRoutes(['staff'], '/discounts');
    await act(async () => await Promise.resolve());
    expect(host.textContent).toContain('Discounts route');

    act(() => root.unmount());
    host.remove();
  });

  it.each(['/discounts/new', '/discounts/42'])('guards each Discount form route for core administrators', async (path) => {
    const { host, root } = renderRoutes(['admin'], path);
    await act(async () => await Promise.resolve());
    expect(host.textContent).toContain('Discount form route');

    act(() => root.unmount());
    host.remove();
  });

  it.each([
    ['Support', ['Support'], 'Orders route'],
    ['Order Manager', ['Order Manager'], 'Orders route'],
    ['Product Manager', ['Product Manager'], 'Products route'],
  ])('uses the existing safe fallback rather than either Discount form for %s', async (_role, userRoles, expectedRoute) => {
    for (const path of ['/discounts/new', '/discounts/42']) {
      const { host, root } = renderRoutes(userRoles, path);
      await act(async () => await Promise.resolve());
      expect(host.textContent).toContain(expectedRoute);
      expect(host.textContent).not.toContain('Discount form route');
      act(() => root.unmount());
      host.remove();
    }
  });

  it('routes /orders/new to the create form before the dynamic order route', async () => {
    const { host, root } = renderRoutes(['Order Manager'], '/orders/new');
    await act(async () => await Promise.resolve());
    expect(host.textContent).toContain('orders.create_title');
    act(() => root.unmount());
    host.remove();
  });

  it('allows Shipping routes only for core administrators', () => {
    expect(canManageShipping(abilitiesFor(['super_admin']))).toBe(true);
    expect(canManageShipping(abilitiesFor(['admin']))).toBe(true);
    expect(canManageShipping(abilitiesFor(['staff']))).toBe(true);
    expect(canManageShipping(abilitiesFor(['Order Manager']))).toBe(false);
    expect(canManageShipping(abilitiesFor(['Support']))).toBe(false);
    expect(canManageShipping(abilitiesFor(['Product Manager']))).toBe(false);
  });

  it('grants Reviews moderation to core admins, Support, and Product Manager but limits deletion to core admins', () => {
    expect(canManageReviews(abilitiesFor(['admin']))).toBe(true);
    expect(canManageReviews(abilitiesFor(['Support']))).toBe(true);
    expect(canManageReviews(abilitiesFor(['Product Manager']))).toBe(true);
    expect(canManageReviews(abilitiesFor(['Order Manager']))).toBe(false);
    expect(canDeleteReviews(['admin'])).toBe(true);
    expect(canDeleteReviews(['Support'])).toBe(false);
    expect(canDeleteReviews(['Product Manager'])).toBe(false);
  });

  it.each([
    ['core administrator', ['admin'], 'Reviews route delete=true'],
    ['Support', ['Support'], 'Reviews route delete=false'],
    ['Product Manager', ['Product Manager'], 'Reviews route delete=false'],
  ])('renders Reviews at /reviews for %s', async (_role, userRoles, expectedRoute) => {
    const { host, root } = renderRoutes(userRoles, '/reviews');
    await act(async () => await Promise.resolve());

    expect(host.textContent).toContain(expectedRoute);

    act(() => root.unmount());
    host.remove();
  });

  it('does not render a Reviews route for Order Manager', async () => {
    const { host, root } = renderRoutes(['Order Manager'], '/reviews');
    await act(async () => await Promise.resolve());

    expect(host.textContent).toContain('Orders route');
    expect(host.textContent).not.toContain('Reviews route');

    act(() => root.unmount());
    host.remove();
  });

  it.each([
    ['Support', ['Support'], 'Orders route'],
    ['Order Manager', ['Order Manager'], 'Orders route'],
    ['Product Manager', ['Product Manager'], 'Products route'],
  ])('renders the safe home fallback rather than Shipping at /shipping for %s', async (_role, userRoles, expectedRoute) => {
    const { host, root } = renderRoutes(userRoles);
    await act(async () => await Promise.resolve());

    expect(host.textContent).toContain(expectedRoute);
    expect(host.textContent).not.toContain('Shipping route');

    act(() => root.unmount());
    host.remove();
  });
});

describe('admin home route resolution', () => {
  it.each([
    ['super_admin', ['super_admin'], '/dashboard'],
    ['admin', ['admin'], '/dashboard'],
    ['staff', ['staff'], '/dashboard'],
    ['Product Manager', ['Product Manager'], '/products'],
    ['Order Manager', ['Order Manager'], '/orders'],
    ['Support', ['Support'], '/orders'],
  ])('routes role %s to its expected home destination %s', (_role, userRoles, expectedRoute) => {
    expect(getAdminHomeRoute(userRoles, abilitiesFor(userRoles))).toBe(expectedRoute);
  });

  it('supports future dashboard route for core admin without altering specialized homes', () => {
    const isCoreAdmin = (roles: string[]) => roles.some((r) => ['super_admin', 'admin', 'staff'].includes(r));
    const futureCandidates: HomeRouteCandidate[] = [
      {
        path: '/dashboard',
        canAccess: (roles) => isCoreAdmin(roles),
      },
      ...ADMIN_HOME_CANDIDATES,
    ];

    expect(getAdminHomeRoute(['admin'], abilitiesFor(['admin']), futureCandidates)).toBe('/dashboard');
    expect(getAdminHomeRoute(['super_admin'], abilitiesFor(['super_admin']), futureCandidates)).toBe('/dashboard');
    expect(getAdminHomeRoute(['staff'], abilitiesFor(['staff']), futureCandidates)).toBe('/dashboard');
    expect(getAdminHomeRoute(['Product Manager'], abilitiesFor(['Product Manager']), futureCandidates)).toBe('/products');
    expect(getAdminHomeRoute(['Order Manager'], abilitiesFor(['Order Manager']), futureCandidates)).toBe('/orders');
    expect(getAdminHomeRoute(['Support'], abilitiesFor(['Support']), futureCandidates)).toBe('/orders');
  });

  it('redirects /dashboard to /dashboard/sales and renders SalesPage', async () => {
    const { host, root } = renderRoutes(['admin'], '/dashboard');
    await act(async () => await Promise.resolve());
    expect(host.textContent).toContain('Sales dashboard route');
    act(() => root.unmount());
    host.remove();
  });

  it('renders ConversionPage at /dashboard/conversion for authorized dashboard roles', async () => {
    for (const role of ['admin', 'Order Manager', 'Support']) {
      const { host, root } = renderRoutes([role], '/dashboard/conversion');
      await act(async () => await Promise.resolve());
      expect(host.textContent).toContain('Conversion dashboard route');
      act(() => root.unmount());
      host.remove();
    }

    const pm = renderRoutes(['Product Manager'], '/dashboard/conversion');
    await act(async () => await Promise.resolve());
    expect(pm.host.textContent).not.toContain('Conversion dashboard route');
    expect(pm.host.textContent).toContain('Products route');
    act(() => pm.root.unmount());
    pm.host.remove();
  });

  it('renders GoalsPage at /goals for core admin and falls back for Product Manager', async () => {
    const { host, root } = renderRoutes(['admin'], '/goals');
    await act(async () => await Promise.resolve());
    expect(host.textContent).toContain('Goals route');
    act(() => root.unmount());
    host.remove();

    const pm = renderRoutes(['Product Manager'], '/goals');
    await act(async () => await Promise.resolve());
    expect(pm.host.textContent).not.toContain('Goals route');
    expect(pm.host.textContent).toContain('Products route');
    act(() => pm.root.unmount());
    pm.host.remove();
  });

  it.each(['super_admin', 'admin', 'staff'])('renders PaymentMethodsPage for core role %s', async (role) => {
    const { host, root } = renderRoutes([role], '/finance/payment-methods');
    await act(async () => await Promise.resolve());

    expect(host.textContent).toContain('Payment methods route');

    act(() => root.unmount());
    host.remove();
  });

  it.each([
    ['Product Manager', ['Product Manager'], 'Products route'],
    ['Order Manager', ['Order Manager'], 'Orders route'],
    ['Support', ['Support'], 'Orders route'],
  ])('uses the safe home fallback rather than Payment Methods for %s', async (_role, userRoles, expectedRoute) => {
    const { host, root } = renderRoutes(userRoles, '/finance/payment-methods');
    await act(async () => await Promise.resolve());

    expect(host.textContent).toContain(expectedRoute);
    expect(host.textContent).not.toContain('Payment methods route');

    act(() => root.unmount());
    host.remove();
  });

  it.each([
    ['customer', ['customer']],
    ['unknown role', ['guest']],
    ['empty roles', []],
  ])('fails closed for Payment Methods when finance access is denied to %s', async (_case, userRoles) => {
    expect(canAccessFinance(abilitiesFor(userRoles))).toBe(false);
    const { host, root } = renderRoutes(userRoles, '/finance/payment-methods');
    await act(async () => await Promise.resolve());

    expect(host.textContent).not.toContain('Payment methods route');

    act(() => root.unmount());
    host.remove();
  });

  it('renders ProfilePage at /profile for all authorized admin roles', async () => {
    for (const role of ['admin', 'Product Manager', 'Order Manager', 'Support']) {
      const { host, root } = renderRoutes([role], '/profile');
      await act(async () => await Promise.resolve());
      expect(host.textContent).toContain('Profile route');
      act(() => root.unmount());
      host.remove();
    }
  });

  it('renders SystemUsersPage at /system/users for core admin and falls back for Product Manager', async () => {
    const { host, root } = renderRoutes(['admin'], '/system/users');
    await act(async () => await Promise.resolve());
    expect(host.textContent).toContain('System users route');
    act(() => root.unmount());
    host.remove();

    const pm = renderRoutes(['Product Manager'], '/system/users');
    await act(async () => await Promise.resolve());
    expect(pm.host.textContent).not.toContain('System users route');
    expect(pm.host.textContent).toContain('Products route');
    act(() => pm.root.unmount());
    pm.host.remove();
  });

  it('renders MediaLibraryPage at /system/media for core admin and falls back for Product Manager', async () => {
    const { host, root } = renderRoutes(['admin'], '/system/media');
    await act(async () => await Promise.resolve());
    expect(host.textContent).toContain('Media library route');
    act(() => root.unmount());
    host.remove();

    const pm = renderRoutes(['Product Manager'], '/system/media');
    await act(async () => await Promise.resolve());
    expect(pm.host.textContent).not.toContain('Media library route');
    expect(pm.host.textContent).toContain('Products route');
    act(() => pm.root.unmount());
    pm.host.remove();
  });

  it('renders RolesPage at /system/roles for core admin and falls back for Product Manager', async () => {
    const { host, root } = renderRoutes(['admin'], '/system/roles');
    await act(async () => await Promise.resolve());
    expect(host.textContent).toContain('Roles route');
    act(() => root.unmount());
    host.remove();

    const pm = renderRoutes(['Product Manager'], '/system/roles');
    await act(async () => await Promise.resolve());
    expect(pm.host.textContent).not.toContain('Roles route');
    expect(pm.host.textContent).toContain('Products route');
    act(() => pm.root.unmount());
    pm.host.remove();
  });

  it('renders ActivityLogsPage at /system/activity-logs for core admin and falls back for Product Manager', async () => {
    const { host, root } = renderRoutes(['admin'], '/system/activity-logs');
    await act(async () => await Promise.resolve());
    expect(host.textContent).toContain('Activity logs route');
    act(() => root.unmount());
    host.remove();

    const pm = renderRoutes(['Product Manager'], '/system/activity-logs');
    await act(async () => await Promise.resolve());
    expect(pm.host.textContent).not.toContain('Activity logs route');
    expect(pm.host.textContent).toContain('Products route');
    act(() => pm.root.unmount());
    pm.host.remove();
  });

  it.each(['super_admin', 'admin', 'staff'])('renders SettingsPage for core role %s', async (role) => {
    const { host, root } = renderRoutes([role], '/system/settings');
    await act(async () => await Promise.resolve());
    expect(host.textContent).toContain('System settings route');
    act(() => root.unmount());
    host.remove();
  });

  it.each([
    ['Product Manager', ['Product Manager'], 'Products route'],
    ['Order Manager', ['Order Manager'], 'Orders route'],
    ['Support', ['Support'], 'Orders route'],
  ])('uses the safe home fallback rather than Settings for %s', async (_role, roles, expectedRoute) => {
    const { host, root } = renderRoutes(roles, '/system/settings');
    await act(async () => await Promise.resolve());
    expect(host.textContent).toContain(expectedRoute);
    expect(host.textContent).not.toContain('System settings route');
    act(() => root.unmount());
    host.remove();
  });

  it.each([
    ['customer', ['customer'], '/dashboard'],
    ['unknown role', ['guest'], '/dashboard'],
    ['empty roles', [], '/dashboard'],
  ])('redirects %s from Settings through the wildcard safe-home route', async (_case, roles, expectedPath) => {
    const { host, root } = renderRoutes(roles, '/system/settings');
    await act(async () => await Promise.resolve());
    expect(host.querySelector('[data-testid="route-path"]')).toHaveTextContent(expectedPath);
    expect(host.textContent).not.toContain('System settings route');
    act(() => root.unmount());
    host.remove();
  });
});

describe('Instagram Posts route', () => {
  it.each(['super_admin', 'admin', 'staff'])('opens /instagram-posts for %s', async (role) => {
    const { host, root } = renderRoutes([role], '/instagram-posts');
    await act(async () => await Promise.resolve());

    expect(host.textContent).toContain('Instagram posts route');

    act(() => root.unmount());
    host.remove();
  });

  it('does not open /instagram-posts for a business role', async () => {
    const { host, root } = renderRoutes(['Content Writer'], '/instagram-posts');
    await act(async () => await Promise.resolve());

    expect(host.textContent).not.toContain('Instagram posts route');

    act(() => root.unmount());
    host.remove();
  });
});

describe('Pinterest Pins route', () => {
  it.each(['super_admin', 'admin', 'staff'])('opens /pinterest-pins for %s', async (role) => {
    const { host, root } = renderRoutes([role], '/pinterest-pins');
    await act(async () => await Promise.resolve());

    expect(host.textContent).toContain('Pinterest pins route');

    act(() => root.unmount());
    host.remove();
  });

  it('opens the address Pinterest sends the owner back to, for an admin only', async () => {
    const allowed = renderRoutes(['admin'], '/system/integrations/pinterest/callback?code=c&state=s');
    await act(async () => await Promise.resolve());
    expect(allowed.host.textContent).toContain('Pinterest callback route');
    act(() => allowed.root.unmount());
    allowed.host.remove();

    const blocked = renderRoutes(['Content Writer'], '/system/integrations/pinterest/callback?code=c&state=s');
    await act(async () => await Promise.resolve());
    expect(blocked.host.textContent).not.toContain('Pinterest callback route');
    act(() => blocked.root.unmount());
    blocked.host.remove();
  });

  it.each(['Content Writer', 'Product Manager', 'Order Manager', 'Support'])('does not open /pinterest-pins for %s', async (role) => {
    const { host, root } = renderRoutes([role], '/pinterest-pins');
    await act(async () => await Promise.resolve());

    expect(host.textContent).not.toContain('Pinterest pins route');

    act(() => root.unmount());
    host.remove();
  });
});

describe('Content Writer admin role handling', () => {
  it('lands on Posts, because that is the main thing the role can open', () => {
    expect(getAdminHomeRoute(['Content Writer'], abilitiesFor(['Content Writer']))).toBe('/posts');
    expect(getAdminHomeRoute(['admin'], abilitiesFor(['admin']))).toBe('/dashboard');
  });

  it.each([
    ['/posts', 'Posts route'],
    ['/posts/new', 'Post form route'],
    ['/posts/12', 'Post form route'],
  ])('opens %s instead of the "use the Filament admin panel" hand-off message', async (path, expectedRoute) => {
    const { host, root } = renderRoutes(['Content Writer'], path);
    await act(async () => await Promise.resolve());

    expect(host.textContent).toContain(expectedRoute);
    expect(host.textContent).not.toContain('Use the Filament admin panel');

    act(() => root.unmount());
    host.remove();
  });

  it.each(['/orders', '/customers', '/products', '/dashboard/sales', '/system/users', '/system/settings'])(
    'sends a Content Writer away from %s to Posts',
    async (path) => {
      const { host, root } = renderRoutes(['Content Writer'], path);
      await act(async () => await Promise.resolve());

      for (const forbidden of ['Orders route', 'Customers route', 'Products route', 'Sales dashboard route', 'System users route', 'System settings route']) {
        expect(host.textContent).not.toContain(forbidden);
      }
      expect(host.querySelector('[data-testid="route-path"]')).toHaveTextContent('/posts');

      act(() => root.unmount());
      host.remove();
    },
  );
});
