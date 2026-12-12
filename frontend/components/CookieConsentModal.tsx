"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import Link from "next/link";

export type ConsentMethod = "accept_all" | "reject_all" | "customize";

type CookieConsentModalProps = {
    open: boolean;
    initialAnalytics: boolean;
    onClose: () => void;
    onSave: (analytics: boolean, method: ConsentMethod) => void;
};

// White-on-orange is only 2.9:1, so buttons stay slate with white text and turn orange with near-black text on hover.
const solidButton =
    "flex-1 min-h-[48px] px-5 rounded-[4px] border-2 border-primary bg-primary text-white text-[14px] font-bold uppercase tracking-[0.04em] transition-colors duration-[250ms] hover:bg-secondary hover:border-secondary hover:text-ink";

export function CookieConsentModal({ open, initialAnalytics, onClose, onSave }: CookieConsentModalProps) {
    const [analytics, setAnalytics] = useState(initialAnalytics);

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, onClose]);

    return (
        <AnimatePresence>
            {open && (
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-primary-dark/55 sm:px-4"
                    onClick={onClose}
                >
                    <motion.div
                        initial={{ opacity: 0, y: 24 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 24 }}
                        transition={{ duration: 0.2 }}
                        className="w-full sm:max-w-[560px] max-h-[88vh] overflow-y-auto rounded-t-[10px] sm:rounded-[6px] border-t-[5px] border-secondary bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="cookie-preferences-title"
                    >
                        <div className="flex items-start justify-between mb-2">
                            <h2 id="cookie-preferences-title" className="text-[22px] font-bold text-primary-dark">
                                Cookie settings
                            </h2>
                            <button
                                onClick={onClose}
                                aria-label="Close"
                                className="flex h-11 w-11 -mt-2 -mr-2 items-center justify-center text-zinc-400 hover:text-primary transition-colors duration-[250ms]"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <p className="text-[15px] text-primary leading-relaxed">
                            Choose which cookies you allow. Your choice is saved on this device. See our{" "}
                            <Link href="/cookie-policy" className="underline underline-offset-2">
                                Cookie Policy
                            </Link>
                            .
                        </p>

                        <div className="mt-4 space-y-4">
                            <div className="rounded-[6px] border border-[#E6D6C9] bg-secondary-light p-4">
                                <div className="flex items-center justify-between gap-3">
                                    <h3 className="text-[16px] font-bold text-primary-dark">Essential</h3>
                                    <span className="whitespace-nowrap rounded-full border border-primary bg-white px-3 py-1 text-[13px] font-bold text-primary-dark">
                                        Always on
                                    </span>
                                </div>
                                <p className="mt-1.5 text-[14px] text-primary">
                                    Stores only your cookie choice so we don’t ask you again. No cart, no sign-in.
                                </p>
                            </div>

                            <div className="rounded-[6px] border border-[#E6D6C9] bg-secondary-light p-4">
                                <div className="flex items-center justify-between gap-3">
                                    <h3 id="cookie-analytics-label" className="text-[16px] font-bold text-primary-dark">
                                        Analytics
                                    </h3>
                                    <button
                                        role="switch"
                                        aria-checked={analytics}
                                        aria-labelledby="cookie-analytics-label"
                                        aria-describedby="cookie-analytics-desc"
                                        onClick={() => setAnalytics((v) => !v)}
                                        className={`relative h-8 w-14 shrink-0 rounded-full border-2 border-primary transition-colors duration-[250ms] ${analytics ? "bg-primary" : "bg-white"}`}
                                    >
                                        <span
                                            className={`absolute top-[3px] left-[3px] h-[22px] w-[22px] rounded-full transition-transform duration-[250ms] ${analytics ? "translate-x-6 bg-white" : "translate-x-0 bg-primary"}`}
                                        />
                                    </button>
                                </div>
                                <p id="cookie-analytics-desc" className="mt-1.5 text-[14px] text-primary">
                                    Google Analytics, which helps us understand how visitors use the site. Off by default; loads only if you turn it on.
                                </p>
                            </div>
                        </div>

                        <div className="mt-5 flex flex-col sm:flex-row sm:flex-wrap gap-2.5">
                            <button
                                onClick={() => onSave(analytics, "customize")}
                                className={`${solidButton} sm:basis-full`}
                            >
                                Save choices
                            </button>
                            <button onClick={() => onSave(true, "accept_all")} className={solidButton}>
                                Accept all
                            </button>
                            <button onClick={() => onSave(false, "reject_all")} className={solidButton}>
                                Reject non-essential
                            </button>
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
