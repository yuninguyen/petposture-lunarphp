"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { CookieConsentModal, type ConsentMethod } from "./CookieConsentModal";
import { OPEN_BANNER_EVENT, getConsent, hasGpcSignal, saveConsent } from "@/lib/cookieConsent";

// White-on-orange is only 2.9:1, so buttons stay slate with white text and turn orange with near-black text on hover.
const buttonBase =
    "flex-1 min-h-[48px] px-5 rounded-[10px] border-2 text-[14px] font-bold uppercase tracking-[0.04em] transition-colors duration-[250ms] hover:bg-secondary hover:border-secondary hover:text-ink";
const solidButton = `${buttonBase} border-primary bg-primary text-white`;
const outlineButton = `${buttonBase} border-primary bg-white text-primary-dark`;

export function CookieBanner() {
    const [visible, setVisible] = useState(false);
    const [modal, setModal] = useState({ open: false, analytics: false, key: 0 });
    const titleRef = useRef<HTMLHeadingElement>(null);

    useEffect(() => {
        if (getConsent()) return;

        if (hasGpcSignal()) {
            saveConsent({ analytics: false, method: "gpc" });
            return;
        }

        // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time client-only check after mount; required to avoid SSR/localStorage hydration mismatch
        setVisible(true);
    }, []);

    // Footer "Cookie Settings" asks for the banner again so a choice can be changed or withdrawn.
    useEffect(() => {
        const reopen = () => {
            setVisible(true);
            setTimeout(() => titleRef.current?.focus(), 0);
        };
        window.addEventListener(OPEN_BANNER_EVENT, reopen);
        return () => window.removeEventListener(OPEN_BANNER_EVENT, reopen);
    }, []);

    const choose = (analytics: boolean, method: ConsentMethod) => {
        saveConsent({ analytics, method });
        setModal((s) => ({ ...s, open: false }));
        setVisible(false);
    };

    const openCustomize = () =>
        setModal((s) => ({ open: true, analytics: getConsent()?.analytics ?? false, key: s.key + 1 }));
    const closeCustomize = useCallback(() => setModal((s) => ({ ...s, open: false })), []);

    return (
        <>
            <AnimatePresence>
                {visible && (
                    <motion.section
                        initial={{ y: 80, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: 80, opacity: 0 }}
                        transition={{ duration: 0.3 }}
                        role="dialog"
                        aria-labelledby="cookie-banner-title"
                        aria-describedby="cookie-banner-desc"
                        className="fixed z-[60] bottom-0 inset-x-0 sm:bottom-4 sm:inset-x-4 sm:mx-auto sm:max-w-[760px] rounded-t-[18px] sm:rounded-[14px] border border-[#E6D6C9] border-t-[5px] border-t-secondary bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-5 shadow-[0_12px_40px_rgba(43,52,59,0.28)]"
                    >
                        <h2
                            id="cookie-banner-title"
                            ref={titleRef}
                            tabIndex={-1}
                            className="mb-1.5 text-[19px] font-bold text-primary-dark outline-none"
                        >
                            Your cookie choices
                        </h2>
                        <p id="cookie-banner-desc" className="mb-4 text-[15px] leading-snug text-primary">
                            We use essential cookies to remember your choice. With your permission, we also use Google Analytics
                            to see which articles are useful. You can change this any time via “Cookie Settings” in the footer.
                        </p>
                        <div className="flex flex-col gap-2.5 sm:flex-row">
                            <button onClick={() => choose(true, "accept_all")} className={solidButton}>
                                Accept all
                            </button>
                            <button onClick={() => choose(false, "reject_all")} className={solidButton}>
                                Reject non-essential
                            </button>
                            <button onClick={openCustomize} className={outlineButton}>
                                Customize
                            </button>
                        </div>
                        <p className="mt-3 text-[13px] text-primary">
                            <Link href="/cookie-policy" className="underline underline-offset-2">
                                Cookie Policy
                            </Link>
                            {" · "}
                            <Link href="/privacy-policy" className="underline underline-offset-2">
                                Privacy Policy
                            </Link>
                        </p>
                    </motion.section>
                )}
            </AnimatePresence>

            <CookieConsentModal
                key={modal.key}
                open={modal.open}
                initialAnalytics={modal.analytics}
                onClose={closeCustomize}
                onSave={choose}
            />
        </>
    );
}
