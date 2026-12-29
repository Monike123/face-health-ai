"use client";

import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { USE_CLERK } from "@/lib/dev";
import { ORG } from "@/lib/org";
import HeaderAuth from "./HeaderAuth";
import Icon from "./Icon";

const NAV = [
  { href: "/how-it-works", label: "How it works", icon: "play" },
  { href: "/research", label: "Research", icon: "flask" },
  { href: "/business", label: "Business", icon: "brief" },
  { href: "/contact", label: "Contact", icon: "mail" },
] as const;

const DOCK = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/#walkthrough", label: "Walkthrough", icon: "play" },
  { href: "/research", label: "Research", icon: "flask" },
  { href: "/business", label: "Business", icon: "brief" },
  { href: "/contact", label: "Contact", icon: "mail" },
  { href: "/privacy", label: "Privacy", icon: "lock" },
  { href: "/scan", label: "Start your scan", icon: "camera" },
] as const;

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  const [dock, setDock] = useState(false);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(false);
        setDock(false);
      }
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);

  const current = (href: string) => (path === href ? "page" : undefined);

  return (
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 320, damping: 30 }}>
      <div className="fh-shell">
        <header className="fh-header">
          <Link href="/" className="fh-brand">
            FaceHealth AI
          </Link>
          <nav className="fh-nav" aria-label="Main">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="fh-nav-link fh-nav-wide" aria-current={current(n.href)}>
                {n.label}
              </Link>
            ))}
            {USE_CLERK ? <HeaderAuth /> : null}
            <Link href="/scan" className="fh-nav-cta">
              Start your scan
            </Link>
            <button className="fh-icon-btn fh-menu-btn" aria-label="Open menu" aria-expanded={menu} onClick={() => setMenu(true)}>
              <Icon name="menu" />
            </button>
          </nav>
        </header>

        <AnimatePresence>
          {menu && (
            <>
              <motion.div className="fh-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMenu(false)} />
              <motion.nav
                className="fh-drawer"
                aria-label="Mobile"
                initial={{ x: "100%" }}
                animate={{ x: 0 }}
                exit={{ x: "100%" }}
              >
                <button className="fh-icon-btn" aria-label="Close menu" autoFocus onClick={() => setMenu(false)}>
                  <Icon name="close" />
                </button>
                {[{ href: "/", label: "Home" }, ...NAV, { href: "/privacy", label: "Privacy" }, { href: "/scan", label: "Start your scan" }].map((n) => (
                  <Link key={n.href} href={n.href} aria-current={current(n.href)} onClick={() => setMenu(false)}>
                    {n.label}
                  </Link>
                ))}
              </motion.nav>
            </>
          )}
        </AnimatePresence>

        <main key={path} className="fh-main">{children}</main>

        <footer className="fh-footer">
          <div>
            <strong>FaceHealth AI</strong>
            <p>Built by {ORG.name}. Wellness use only, not a medical device.</p>
          </div>
          <div>
            <a href={`mailto:${ORG.email}`}>{ORG.email}</a>
            <p>{ORG.address}</p>
          </div>
          <nav aria-label="Footer">
            <Link href="/contact">Contact</Link>
            <Link href="/privacy">Privacy</Link>
          </nav>
        </footer>

        <div className="fh-dock">
          <AnimatePresence>
            {dock && (
              <motion.nav
                id="fh-dock-menu"
                className="fh-dock-menu"
                aria-label="Shortcuts"
                initial={{ opacity: 0, scale: 0.97, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, y: 8 }}
              >
                {DOCK.map((d) => (
                  <Link key={d.href} href={d.href} aria-current={current(d.href)} onClick={() => setDock(false)}>
                    <Icon name={d.icon} size={18} />
                    {d.label}
                  </Link>
                ))}
              </motion.nav>
            )}
          </AnimatePresence>
          <button
            className="fh-dock-btn"
            aria-label={dock ? "Close shortcuts" : "Open shortcuts"}
            aria-expanded={dock}
            aria-controls="fh-dock-menu"
            onClick={() => setDock(!dock)}
          >
            <Icon name={dock ? "close" : "grid"} />
          </button>
        </div>
      </div>
    </MotionConfig>
  );
}
