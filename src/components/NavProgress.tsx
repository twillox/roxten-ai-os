"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

/** Thin orange bar at the top the moment a link is clicked, so a click always feels answered. */
export function NavProgress() {
  const path = usePathname();
  const [on, setOn] = useState(false);

  useEffect(() => { setOn(false); }, [path]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname) return;
      setOn(true);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => setOn(false), 15000); // never stick
    return () => clearTimeout(t);
  }, [on]);

  if (!on) return null;
  return <div className="nav-progress fixed inset-x-0 top-0 z-[200] h-[3px]" />;
}
