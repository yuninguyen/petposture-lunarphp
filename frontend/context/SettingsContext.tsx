"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { getApiBaseUrl } from "@/lib/api";

interface ShopSocialLinks {
    facebook: string | null;
    instagram: string | null;
    twitter: string | null;
    tiktok: string | null;
    pinterest: string | null;
    youtube: string | null;
}

interface ShopContact {
    phone: string | null;
    address: string | null;
}

interface ShopSettings {
    shop_name: string;
    shop_logo: string | null;
    shop_favicon: string | null;
    description: string | null;
    social: ShopSocialLinks;
    contact: ShopContact;
    /** True while the site has an Amazon Associate tag: the footer then carries the Associates disclosure. */
    amazonAssociate: boolean;
}

const defaults: ShopSettings = {
    shop_name: "PetPosture",
    shop_logo: null,
    shop_favicon: null,
    description:
        "Dogs aren't one-size-fits-all. PetPosture helps owners choose products that fit their dog's breed, body type and everyday habits — for feeding, comfort, mobility and walking.",
    social: {
        facebook: null,
        instagram: null,
        twitter: null,
        tiktok: null,
        pinterest: null,
        youtube: null,
    },
    contact: {
        phone: "+1 (916) 623-5368",
        // No address until the LLC has a real one: it is entered in the admin (SEO & Social > Business address).
        address: null,
    },
    amazonAssociate: false,
};

const SettingsContext = createContext<ShopSettings>(defaults);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
    const [settings, setSettings] = useState<ShopSettings>(defaults);

    useEffect(() => {
        fetch(`${getApiBaseUrl()}/api/settings`)
            .then((r) => r.json())
            .then((json) => {
                const d = json?.data ?? {};
                setSettings({
                    shop_name: d.shop_name || defaults.shop_name,
                    shop_logo: d.shop_logo || null,
                    shop_favicon: d.shop_favicon || null,
                    description: d.description || defaults.description,
                    social: {
                        facebook: d.social?.facebook || null,
                        instagram: d.social?.instagram || null,
                        twitter: d.social?.twitter || null,
                        tiktok: d.social?.tiktok || null,
                        pinterest: d.social?.pinterest || null,
                        youtube: d.social?.youtube || null,
                    },
                    contact: {
                        phone: d.contact?.phone || defaults.contact.phone,
                        address: d.contact?.address || defaults.contact.address,
                    },
                    amazonAssociate: d.affiliate?.amazon_associate_tag_set === true,
                });
            })
            .catch(() => {
                // silently fall back to defaults
            });
    }, []);

    return (
        <SettingsContext.Provider value={settings}>
            {children}
        </SettingsContext.Provider>
    );
}

export const useSettings = () => useContext(SettingsContext);
