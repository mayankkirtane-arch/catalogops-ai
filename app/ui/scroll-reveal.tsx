"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

// Reveal public sections once as they approach the viewport. Keep workspace
// controls and already-visible content in their normal positions.
const targets = [
  "#content main > section",
  "#content main > .catalog-flow",
  "#content main > .tool-process",
  "#content main > .feed-upload",
  "#content main > .sample-picker",
  "#content main .service-grid > *",
].join(",");

export function ScrollReveal() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname.startsWith("/workspace") || pathname.startsWith("/clients") ||
        typeof IntersectionObserver === "undefined") return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const seen = new WeakSet<Element>();
    const pending = new Set<Element>();
    let frame = 0;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.setAttribute("data-scroll-reveal", "visible");
        observer.unobserve(entry.target);
        pending.delete(entry.target);
      }
    }, { rootMargin: "0px 0px -5% 0px", threshold: 0 });

    function scan() {
      frame = 0;
      if (motion.matches) return;
      document.querySelectorAll<HTMLElement>(targets).forEach(element => {
        if (seen.has(element)) return;
        seen.add(element);
        if (element.parentElement?.closest("[data-scroll-reveal]")) return;
        // Never hide content that is already on screen during hydration.
        if (element.getBoundingClientRect().top < window.innerHeight + 24) return;
        element.setAttribute("data-scroll-reveal", "pending");
        pending.add(element);
        observer.observe(element);
      });
    }

    const changes = new MutationObserver(() => {
      if (!frame) frame = window.requestAnimationFrame(scan);
    });
    const content = document.getElementById("content");
    if (content) changes.observe(content, { childList: true, subtree: true });
    function resetMotion() {
      if (!motion.matches) { scan(); return; }
      for (const element of pending) {
        observer.unobserve(element);
        element.removeAttribute("data-scroll-reveal");
      }
      pending.clear();
    }
    function revealFocus(event: FocusEvent) {
      const element = event.target instanceof Element
        ? event.target.closest('[data-scroll-reveal="pending"]') : null;
      if (!element) return;
      element.setAttribute("data-scroll-reveal", "visible");
      observer.unobserve(element);
      pending.delete(element);
    }
    motion.addEventListener("change", resetMotion);
    document.addEventListener("focusin", revealFocus);
    scan();
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      changes.disconnect();
      observer.disconnect();
      motion.removeEventListener("change", resetMotion);
      document.removeEventListener("focusin", revealFocus);
      document.querySelectorAll("[data-scroll-reveal]").forEach(element =>
        element.removeAttribute("data-scroll-reveal"));
    };
  }, [pathname]);

  return null;
}
