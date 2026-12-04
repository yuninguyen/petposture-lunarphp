import './globals.css';

import type { Metadata } from 'next';
import { Hanken_Grotesk, Lato, Dancing_Script } from 'next/font/google';
import { CartProvider } from '@/context/CartContext';
import { AuthProvider } from '@/context/AuthContext';
import { WishlistProvider } from '@/context/WishlistContext';
import { SettingsProvider } from '@/context/SettingsContext';
import { CartDrawer } from '@/components/shop/CartDrawer';
import { AttributionTracker } from '@/components/AttributionTracker';
import { CookieBanner } from '@/components/CookieBanner';
import { GoogleAnalytics } from '@/components/GoogleAnalytics';
import { SITE_URL } from '@/lib/site';
import { getApiBaseUrl } from '@/lib/api';
import { STOREFRONT_SETTINGS_TAG } from '@/lib/storefront-cache-tags';

const hankenGrotesk = Hanken_Grotesk({ subsets: ['latin'], weight: ['400', '700'], display: 'swap' });
const lato = Lato({ subsets: ['latin'], weight: ['700'], display: 'swap' });
const dancingScript = Dancing_Script({ subsets: ['latin'], weight: ['400'], display: 'swap' });

const DEFAULT_DESCRIPTION = 'Breed-focused pet product recommendations based on practical fit, materials, usability and everyday comfort.';

async function getShopSettings() {
  let shopName = 'PetPosture';
  let shopLogo: string | null = null;
  let description: string | null = null;
  let social: { facebook?: string | null; instagram?: string | null; twitter?: string | null; tiktok?: string | null; pinterest?: string | null; youtube?: string | null } = {};
  let contact: { phone?: string | null; address?: string | null } = {};
  let googleAnalyticsId: string | null = null;
  try {
    const res = await fetch(`${getApiBaseUrl()}/api/settings`, { next: { revalidate: 3600, tags: [STOREFRONT_SETTINGS_TAG] } });
    const json = await res.json();
    shopName = json?.data?.shop_name || shopName;
    shopLogo = json?.data?.shop_logo || null;
    description = json?.data?.description || null;
    social = json?.data?.social || {};
    contact = json?.data?.contact || {};
    googleAnalyticsId = json?.data?.analytics?.google_analytics_id || null;
  } catch { }

  return { shopName, shopLogo, description, social, contact, googleAnalyticsId };
}

export async function generateMetadata(): Promise<Metadata> {
  const { shopName, description } = await getShopSettings();

  const metaDescription = description || DEFAULT_DESCRIPTION;
  const socialPreview = {
    url: '/assets/banner/social-preview.webp',
    width: 1200,
    height: 630,
    alt: `${shopName} pet products`,
  };

  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: `${shopName} — Breed-Focused Pet Product Recommendations`,
      template: `%s | ${shopName}`,
    },
    description: metaDescription,
    openGraph: {
      siteName: shopName,
      type: 'website',
      url: SITE_URL,
      title: `${shopName} — Breed-Focused Pet Product Recommendations`,
      description: metaDescription,
      images: [socialPreview],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${shopName} — Breed-Focused Pet Product Recommendations`,
      description: metaDescription,
      images: [socialPreview.url],
    },
    other: {
      // Pinterest domain claim; needed before the Pinterest API app can be approved.
      'p:domain_verify': 'd953ca1d230e7a63b51d67fbed96af7b',
    },
    icons: {
      icon: [{ url: '/favicon.png', sizes: '96x96', type: 'image/png' }],
      shortcut: [{ url: '/favicon.png', sizes: '96x96', type: 'image/png' }],
      apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { googleAnalyticsId } = await getShopSettings();

  return (
    <html
      lang="en"
      style={
        {
          '--font-hanken': `${hankenGrotesk.style.fontFamily}, "Avenir Next", "Segoe UI", sans-serif`,
          '--font-lato': `${lato.style.fontFamily}, "Arial Narrow", "Segoe UI", sans-serif`,
          '--font-dancing': `${dancingScript.style.fontFamily}, "Brush Script MT", cursive`,
        } as React.CSSProperties
      }
    >
      <body>
        {/* Impact site verification. Impact reads `value`, not `content`, which the metadata API cannot write. */}
        <meta {...{ name: 'impact-site-verification', value: 'f08793de-4521-484e-81e9-f3b90a0b0cda' }} />
        {googleAnalyticsId ? <GoogleAnalytics measurementId={googleAnalyticsId} /> : null}
        <SettingsProvider>
          <AuthProvider>
            <WishlistProvider>
              <CartProvider>
                <AttributionTracker />
                {children}
                <CartDrawer />
                <CookieBanner />
              </CartProvider>
            </WishlistProvider>
          </AuthProvider>
        </SettingsProvider>
      </body>
    </html>
  );
}
