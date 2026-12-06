"use client";

import Link from "next/link";
import Image from "next/image";
import { User, Menu, Phone, Mail, Clock, X, Facebook, Instagram, Twitter, Youtube, ChevronRight, LogOut } from "lucide-react";
import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/context/AuthContext";
import { useSettings } from "@/context/SettingsContext";
import { TikTokIcon, PinterestIcon } from "@/lib/socialIcons";

export default function Header() {
const [mobileOpen, setMobileOpen] = useState(false);
const pathname = usePathname();
// SHOP-HIDDEN: the product search state and its /shop?q= submit handler were removed with the search
// boxes. Revert the "hide the shop chrome" commit to restore them.
  // SHOP-HIDDEN: useCart() (items, setCartOpen) and useWishlist() fed the removed cart and wishlist icons.
  const { user, logout } = useAuth();
  const { shop_name, shop_logo, contact, social } = useSettings();
  const logoSrc = shop_logo || "/assets/logo/Logo-PetPosture-1-e1761840892773.webp";
  const phone = contact.phone || "+1 (916) 623-5368";
  const phoneHref = `tel:${phone.replace(/[^\d+]/g, "")}`;

  const isActive = (path: string) => pathname === path;

  // Body scroll lock logic
  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [mobileOpen]);

  const navLinkClass = (path: string) =>
    `flex items-center h-full whitespace-nowrap md:px-3 lg:px-6 transition-colors ${isActive(path)
      ? "bg-secondary text-ink"
      : "text-gray-100 hover:text-ink hover:bg-secondary"
    }`;

  return (
    <header className="w-full relative z-50 flex flex-col font-sans">
      {/* SHOP-HIDDEN: the "Free Shipping on all US orders over $50" announcement bar was here. PetPosture
          does not sell while the shop is hidden. Revert the "hide the shop chrome" commit to restore it. */}

      {/* Top Bar - White */}
      <div className="bg-white h-[70px] md:h-[80px] border-b border-zinc-100 relative z-30">
        <div className="max-w-[1200px] mx-auto w-full px-4 md:px-6 flex items-center justify-between h-full gap-4 md:gap-8">

          {/* Mobile Menu Toggle */}
          <button
            className="md:hidden flex h-10 w-10 items-center justify-center text-primary hover:text-rust transition-colors"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Menu"
          >
            <Menu size={24} strokeWidth={2.5} />
          </button>

          {/* Left: Logo */}
          <Link href="/" className="absolute left-1/2 flex -translate-x-1/2 flex-shrink-0 items-center md:static md:translate-x-0">
            <Image
              src={logoSrc}
              alt={`${shop_name} Logo`}
              width={400}
              height={140}
              sizes="150px"
              priority
              className="h-[46px] w-auto object-contain md:h-[45px]"
            />
          </Link>

          {/* SHOP-HIDDEN: the desktop product search box (it searched /shop?q=) was here, between the logo
              and the icons. Revert the "hide the shop chrome" commit to restore it. */}
          <div className="hidden flex-1 md:block" aria-hidden="true" />

          {/* Right: Icons */}
          <div className="flex items-center gap-4 md:gap-6 text-primary flex-shrink-0">
            {/* SHOP-HIDDEN: the wishlist heart icon (link to /wishlist, with its item count) was here. Revert the
                "hide the shop chrome" commits to restore it. */}
            {user ? (
              <div className="hidden md:flex items-center gap-3">
                <Link href="/account" className="text-sm font-bold text-rust hidden lg:block hover:underline">
                  Hi, {user.name.split(' ')[0]}
                </Link>
                <Link href="/account" className="hover:text-rust transition-colors" title="My Account" aria-label="My account">
                  <User size={22} strokeWidth={2} aria-hidden="true" />
                </Link>
                <button onClick={logout} className="hover:text-rust transition-colors" title="Log Out" aria-label="Log out">
                  <LogOut size={22} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
            ) : null}
            {/* SHOP-HIDDEN: for a visitor, the user icon linking to /sign-in was here (the /sign-in page itself is
                untouched). Someone already signed in keeps the account and log-out controls. Revert the "hide the
                shop" commits to restore it. */}
            {/* SHOP-HIDDEN: the shopping-cart button (opens the cart drawer, with its item count) was here. Revert
                the "hide the shop chrome" commits to restore it. */}
          </div>

        </div>
      </div>

      {/* Secondary Navigation (Dark Blue) */}
      <nav className="hidden md:block bg-primary text-gray-100 h-[45px] relative z-40" aria-label="Main menu">
        <div className="max-w-[1200px] mx-auto w-full px-6 flex justify-between h-full">

          {/* Main Links */}
          <ul className="flex items-center text-[13px] font-bold uppercase tracking-[0.1em] h-full" style={{ fontFamily: "var(--font-lato), sans-serif" }}>
            <li className="h-full">
              <Link href="/" className={navLinkClass("/")}>
                Home
              </Link>
            </li>
            {/* SHOP-HIDDEN: the "Shop" nav link is removed while the shop is hidden. Revert the Step 1 commit to restore. */}
            <li className="h-full">
              <Link href="/our-mission" className={navLinkClass("/our-mission")}>
                Our Mission
              </Link>
            </li>
            <li className="h-full">
              <Link href="/picks" className={navLinkClass("/picks")}>
                Picks
              </Link>
            </li>
            <li className="h-full">
              <Link href="/blog" className={navLinkClass("/blog")}>
                Blog
              </Link>
            </li>
            <li className="h-full">
              <Link href="/contact" className={navLinkClass("/contact")}>
                Contact
              </Link>
            </li>
          </ul>


          {/* Utility Links */}
          <ul className="flex items-center text-[13px] font-bold uppercase tracking-[0.1em] divide-x divide-white/10 h-full" style={{ fontFamily: "var(--font-lato), sans-serif" }}>
            <li className="h-full relative group flex items-center hover:bg-white/10 transition-all duration-300">
              <a href="mailto:support@petposture.com" className="flex items-center gap-2.5 h-full whitespace-nowrap md:px-4 lg:px-6 hover:text-secondary transition-colors text-gray-100">
                <Mail size={14} className="text-secondary" /> <span className="md:sr-only xl:not-sr-only">Support</span>
              </a>
              <NavTooltip textCase="lowercase">support@petposture.com</NavTooltip>
            </li>
            <li className="h-full relative group flex items-center hover:bg-white/10 transition-all duration-300">
              <span className="flex items-center gap-2.5 h-full whitespace-nowrap md:px-4 lg:px-6 text-gray-100 cursor-default">
                <Clock size={14} className="text-secondary" /> <span className="md:sr-only xl:not-sr-only">10:00 AM - 8:00 PM</span>
              </span>
              <NavTooltip textCase="uppercase">10:00 AM - 8:00 PM</NavTooltip>
            </li>
            <li className="h-full relative group flex items-center hover:bg-white/10 transition-all duration-300">
              <a href={phoneHref} className="flex items-center gap-2.5 h-full whitespace-nowrap md:px-4 lg:px-6 hover:text-secondary transition-colors text-gray-100">
                <Phone size={14} className="text-secondary" /> <span className="md:sr-only xl:not-sr-only">{phone}</span>
              </a>
              <NavTooltip textCase="lowercase">{phone}</NavTooltip>
            </li>
          </ul>

        </div>
      </nav>

      {/* SHOP-HIDDEN: the mobile product search box (it searched /shop?q=) was here, shown outside the
          blog routes. Revert the "hide the shop chrome" commit to restore it. */}

      {/* Mobile Drawer Overlay - Professional Redesign */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            {/* Backdrop Blur */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[100] md:hidden"
            />

            {/* Side Drawer */}
            <motion.div
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="fixed inset-y-0 left-0 w-[85%] max-w-[400px] bg-white z-[110] md:hidden flex flex-col shadow-2xl"
            >
              {/* Drawer Header */}
              <div className="flex items-center justify-between px-6 h-[70px] border-b border-zinc-100 relative">
                <Link href="/" onClick={() => setMobileOpen(false)} className="flex-shrink-0 flex items-center">
                  <Image
                    src={logoSrc}
                    alt={`${shop_name} Logo`}
                    width={320}
                    height={100}
                    sizes="120px"
                    className="h-[38px] w-auto object-contain"
                  />
                </Link>
                <button
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close menu"
                  className="p-2 text-primary hover:bg-zinc-100 rounded-full transition-colors relative z-[60]"
                >
                  <X size={24} aria-hidden="true" />
                </button>
              </div>

              {/* Scrollable Content */}
              <div className="flex-1 overflow-y-auto px-6 py-6">
                {/* Primary Nav Links */}
                <nav className="space-y-1">
                  {[
                    { label: "Home", href: "/" },
                    { label: "Our Mission", href: "/our-mission" },
                    { label: "Picks", href: "/picks" },
                    { label: "Blog", href: "/blog" },
                    { label: "Contact", href: "/contact" },
                  ].map((item) => (
                    <Link
                      key={item.label}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center justify-between px-4 py-4 rounded-xl group transition-all duration-300 mb-1 ${isActive(item.href) ? "bg-secondary" : "text-primary hover:bg-zinc-50"
                        }`}
                    >
                      <span className={`text-[14px] font-bold uppercase tracking-widest transition-colors duration-300 ${isActive(item.href) ? "text-ink" : "group-hover:text-rust"}`}>
                        {item.label}
                      </span>
                      <ChevronRight size={18} className={`transition-all duration-300 ${isActive(item.href) ? "text-ink translate-x-1" : "group-hover:text-rust group-hover:translate-x-1"}`} />
                    </Link>
                  ))}
                </nav>

                {/* SHOP-HIDDEN: for a visitor this block was a "Login / Register" row linking to /sign-in. A signed-in
                    user still gets "My Account" and "Log Out". Revert the "hide the shop" commits to restore it. */}
                {user && (
                  <div className="mt-8 border-t border-zinc-100 pt-6">
                    <Link
                      href="/account"
                      onClick={() => setMobileOpen(false)}
                      className="flex items-center justify-between rounded-xl bg-zinc-50 px-4 py-4 text-primary transition-colors hover:bg-zinc-100"
                    >
                      <span className="flex items-center gap-3 text-[14px] font-bold uppercase tracking-widest">
                        <User size={18} aria-hidden="true" />
                        My Account
                      </span>
                      <ChevronRight size={18} aria-hidden="true" />
                    </Link>
                    <button
                      onClick={() => {
                        logout();
                        setMobileOpen(false);
                      }}
                      className="mt-3 flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-[13px] font-bold uppercase tracking-widest text-rust transition-colors hover:bg-rust/5"
                    >
                      <LogOut size={18} aria-hidden="true" />
                      Log Out
                    </button>
                  </div>
                )}

                {/* Secondary Info */}
                <div className="mt-10 pt-8 border-t border-zinc-100 space-y-6">
                  <div className="flex items-center gap-4 text-primary">
                    <div className="w-10 h-10 rounded-full bg-zinc-50 flex items-center justify-center text-rust shadow-sm">
                      <Phone size={18} />
                    </div>
                    <div>
                      <div className="text-xs uppercase font-bold text-gray-400 tracking-wider">Call Us</div>
                      <a href={phoneHref} className="text-[14px] font-bold">{phone}</a>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 text-primary">
                    <div className="w-10 h-10 rounded-full bg-zinc-50 flex items-center justify-center text-rust shadow-sm">
                      <Mail size={18} />
                    </div>
                    <div>
                      <div className="text-xs uppercase font-bold text-gray-400 tracking-wider">Email Us</div>
                      <a href="mailto:support@petposture.com" className="text-[14px] font-bold">support@petposture.com</a>
                    </div>
                  </div>
                </div>

                {/* Social Links */}
                <div className="mt-10 flex flex-wrap gap-4">
                  {[
                    { Icon: Facebook, label: "Facebook", href: social.facebook },
                    { Icon: Instagram, label: "Instagram", href: social.instagram },
                    { Icon: Twitter, label: "Twitter", href: social.twitter },
                    { Icon: TikTokIcon, label: "TikTok", href: social.tiktok },
                    { Icon: PinterestIcon, label: "Pinterest", href: social.pinterest },
                    { Icon: Youtube, label: "Youtube", href: social.youtube },
                  ]
                    .filter(({ href }) => href)
                    .map(({ Icon, label, href }) => (
                      <a
                        key={label}
                        href={href!}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={label}
                        className="w-10 h-10 rounded-full border border-zinc-100 flex items-center justify-center text-primary hover:bg-secondary hover:text-ink transition-all duration-300 shadow-sm"
                      >
                        <Icon size={18} />
                      </a>
                    ))}
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </header>
  );
}

function NavTooltip({ children, textCase = 'lowercase' }: { children: React.ReactNode, textCase?: 'lowercase' | 'uppercase' }) {
  return (
    <div className={`absolute bottom-[55px] left-1/2 -translate-x-1/2 px-4 py-2.5 bg-primary text-white text-sm rounded shadow-2xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-300 translate-y-2 group-hover:translate-y-0 whitespace-nowrap z-[9999] font-sans font-medium pointer-events-none ${textCase} after:content-[''] after:absolute after:top-full after:left-1/2 after:-translate-x-1/2 after:border-8 after:border-transparent after:border-t-primary max-xl:left-auto max-xl:right-0 max-xl:translate-x-0 max-xl:after:left-auto max-xl:after:right-4 max-xl:after:translate-x-0`}>
      {children}
    </div>
  );
}
