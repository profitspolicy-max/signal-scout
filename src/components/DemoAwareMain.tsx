"use client";

import { usePathname } from "next/navigation";

// Demo pages own their full canvas (no max-width container, no padding);
// everything else gets the standard app frame.
export function DemoAwareMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname?.startsWith("/demo")) return <main>{children}</main>;
  return <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>;
}
