import type { Metadata, Viewport } from "next";
import { Bitter, Cabin, Caprasimo, Fraunces } from "next/font/google";
import { Shell } from "@/components/site/shell";
import { DesignArrives } from "@/design/arrive";
import { Arrive } from "@/kit/Arrive";
import { siteConfig } from "@/lib/site";
import { LanguageRuntime } from "./language";
import "@/styles/base.css";
import "@/styles/controls.css";
import "@/styles/site.css";

const caprasimo = Caprasimo({ variable: "--font-caprasimo", weight: "400", subsets: ["latin"], display: "swap" });
const cabin = Cabin({ variable: "--font-cabin", subsets: ["latin"], display: "swap" });
// Caprasimo has no ą, ş or ệ and no Cyrillic. The family that it was drawn from, and a heavy slab, stand in there. Only those languages load them.
const fraunces = Fraunces({ variable: "--font-fraunces", weight: "900", subsets: ["latin", "latin-ext", "vietnamese"], display: "swap", preload: false });
const bitter = Bitter({ variable: "--font-bitter", weight: "900", subsets: ["cyrillic"], display: "swap", preload: false });

const title = `${siteConfig.name} — ${siteConfig.tagline}`;
const card = { url: "/social/en.png", width: 1200, height: 630, alt: "SeedMill — free mock data generator that runs in your browser" };

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: { default: title, template: `%s · ${siteConfig.name}` },
  description: siteConfig.description,
  keywords: siteConfig.keywords,
  applicationName: siteConfig.name,
  alternates: { canonical: "/" },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/icon.svg", type: "image/svg+xml", sizes: "any" },
    ],
    apple: "/icons/apple.png",
  },
  openGraph: { type: "website", siteName: siteConfig.name, title, description: siteConfig.description, url: "/", images: [card] },
  twitter: { card: "summary_large_image", title, description: siteConfig.description, images: [card.url] },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e6f1d2" },
    { media: "(prefers-color-scheme: dark)", color: "#14240f" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${caprasimo.variable} ${cabin.variable} ${fraunces.variable} ${bitter.variable}`}>
      <head>
        <DesignArrives here="new" />
      </head>
      <body>
        <Arrive />
        <Shell>{children}</Shell>
        <LanguageRuntime />
      </body>
    </html>
  );
}
