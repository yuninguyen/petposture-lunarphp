"use client";

import { useEffect, useState } from "react";
import Script from "next/script";
import { CONSENT_CHANGED_EVENT, getConsent } from "@/lib/cookieConsent";

declare global {
    interface Window {
        dataLayer?: unknown[][];
    }
}

export function GoogleAnalytics({ measurementId }: { measurementId: string }) {
    const [allowed, setAllowed] = useState(false);

    useEffect(() => {
        const check = () => {
            const ok = getConsent()?.analytics === true;
            // Google's documented opt-out switch: once consent is withdrawn, an already-loaded gtag stops sending hits.
            (window as unknown as Record<string, unknown>)[`ga-disable-${measurementId}`] = !ok;
            setAllowed(ok);
        };

        check();
        window.addEventListener(CONSENT_CHANGED_EVENT, check);
        return () => window.removeEventListener(CONSENT_CHANGED_EVENT, check);
    }, [measurementId]);

    if (!allowed) return null;

    return (
        <>
            <Script
                src={`https://www.googletagmanager.com/gtag/js?id=${measurementId}`}
                strategy="afterInteractive"
            />
            <Script id="ga4-init" strategy="afterInteractive">
                {`window.dataLayer = window.dataLayer || [];
                  function gtag(){dataLayer.push(arguments);}
                  gtag('js', new Date());
                  gtag('config', '${measurementId}');`}
            </Script>
        </>
    );
}
