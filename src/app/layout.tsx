import type { Metadata } from "next";
import "./globals.css";
import { Nav } from "@/components/Nav";
import { DemoAwareMain } from "@/components/DemoAwareMain";

export const metadata: Metadata = {
  title: "Signal Scout",
  description: "Verified local lead signals, scored offers, first-draft deliverables.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Nav />
        <DemoAwareMain>{children}</DemoAwareMain>
      </body>
    </html>
  );
}
