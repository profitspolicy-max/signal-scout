"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// App chrome. Hidden on /demo/* -- demo pages are shown to leads and must
// carry zero internal tool branding.
export function Nav() {
  const pathname = usePathname();
  if (pathname?.startsWith("/demo")) return null;
  return (
    <header className="border-b border-zinc-800 bg-zinc-900">
      <nav className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
        <Link href="/" className="text-lg font-bold text-emerald-400">
          Signal Scout
        </Link>
        <Link href="/" className="text-sm text-zinc-300 hover:text-white">Audit</Link>
        <Link href="/businesses" className="text-sm text-zinc-300 hover:text-white">Businesses</Link>
        <Link href="/offers" className="text-sm text-zinc-300 hover:text-white">Offers</Link>
        <Link href="/settings" className="text-sm text-zinc-300 hover:text-white">Settings</Link>
      </nav>
    </header>
  );
}
