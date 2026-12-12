const STORAGE_KEY = "petposture-cookie-consent";
export const CONSENT_CHANGED_EVENT = "petposture-cookie-consent-changed";
export const OPEN_BANNER_EVENT = "petposture-open-cookie-banner";

export type CookieConsent = {
    essential: true;
    analytics: boolean;
    method: "accept_all" | "reject_all" | "customize" | "gpc";
    decidedAt: number;
};

// Asks the banner to show itself again (footer "Cookie Settings").
export function openCookieBanner(): void {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new Event(OPEN_BANNER_EVENT));
}

// Google Analytics cookies: "_ga" and "_ga_<container id>". Removed when analytics consent is withdrawn.
export function clearAnalyticsCookies(): void {
    if (typeof document === "undefined") return;

    const host = window.location.hostname;
    const parts = host.split(".");
    const domains = new Set<string | undefined>([undefined, host]);
    for (let i = 0; i < parts.length - 1; i++) domains.add("." + parts.slice(i).join("."));

    for (const entry of document.cookie.split(";")) {
        const name = entry.split("=")[0].trim();
        if (name !== "_ga" && !name.startsWith("_ga_")) continue;
        for (const domain of domains) {
            document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain ? `; domain=${domain}` : ""}`;
        }
    }
}

export function hasGpcSignal(): boolean {
    if (typeof navigator === "undefined") return false;
    return (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
}

export function getConsent(): CookieConsent | null {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? (JSON.parse(raw) as CookieConsent) : null;
    } catch {
        return null;
    }
}

export function saveConsent(consent: Omit<CookieConsent, "essential" | "decidedAt">): CookieConsent {
    const full: CookieConsent = { essential: true, decidedAt: Date.now(), ...consent };

    if (!full.analytics) clearAnalyticsCookies();

    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(full));
        window.dispatchEvent(new CustomEvent(CONSENT_CHANGED_EVENT, { detail: full }));
    } catch { }

    return full;
}
