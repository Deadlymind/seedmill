import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { DesignNote } from "@/design/DesignSwitch";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "SeedMill generates mock data entirely in your browser. No uploads, no accounts, no database and no tracking.",
  alternates: { canonical: "/privacy/" },
};

const sections: { title: string; body: string[] }[] = [
  {
    title: "The short version",
    body: [
      "SeedMill never receives your schemas or the data you generate. Everything is produced by code running inside your own browser tab. There are no servers that generate data, no database and no user accounts.",
    ],
  },
  {
    title: "What happens when you generate data",
    body: [
      "Rows are created on your device, in a background thread (a Web Worker), from the schema and the seed. Files are saved through your browser's normal download mechanism, or written directly into a file you choose if you use \"Save straight to disk\".",
      "SeedMill does not read any of your existing data. It only creates new, synthetic data.",
    ],
  },
  {
    title: "The data itself is synthetic",
    body: [
      "Names come from lists of common given and family names. Companies, towns and streets are assembled from generic parts. Email addresses use example.com, example.org and example.net, phone numbers use ranges reserved for fiction, and IP addresses use ranges reserved for documentation. SeedMill has no field types for payment card numbers, bank details or government identifiers.",
      "A generated name can match a real person's name by chance, as any combination of common names can. No generated record describes a real person.",
    ],
  },
  {
    title: "Data we collect",
    body: [
      "SeedMill does not collect, store or transmit your schemas, your generated data or any personal information.",
      "The site is delivered as static files. Like any website, the hosting provider that serves those files may keep standard technical access logs (such as IP address, browser type and time of request) for security and reliability. These logs never contain your schemas or generated data.",
    ],
  },
  {
    title: "Cookies and local storage",
    body: [
      "SeedMill does not use tracking or advertising cookies. Three things are saved in your browser's local storage so they persist between visits: your light or dark theme preference, the schema you are working on together with your export settings, and any schemas you choose to save by name. They never leave your device, and you can clear them at any time from your browser settings.",
    ],
  },
  {
    title: "Share links",
    body: [
      "A share link contains the schema itself, compressed, in the part of the address after the # sign. Browsers do not send that part to a server when a link is opened, so the schema travels only inside the link. Anyone who has the link can read the schema, so share it as you would share the schema file.",
    ],
  },
  {
    title: "Clipboard and files",
    body: [
      "The Copy buttons write to your clipboard only when you press them; the clipboard is never read. A schema file you open is read in your browser and is not uploaded.",
    ],
  },
  {
    title: "Third parties",
    body: [
      "No third-party analytics, advertising or tracking scripts are loaded by the application. The open-source libraries it uses are bundled with the site and run locally.",
    ],
  },
  {
    title: "Working offline",
    body: ["Once the generator has loaded you can disconnect from the internet and keep working. This is a simple way to verify that nothing is sent anywhere."],
  },
  {
    title: "Changes to this policy",
    body: ["If this policy changes, the updated version will be published on this page with a new revision date."],
  },
];

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-24">
      <p className="text-sm font-medium text-brand">Privacy</p>
      <h1 className="mt-2 text-4xl font-bold tracking-tight">Privacy policy</h1>
      <p className="mt-3 text-sm text-muted-foreground">Last updated: December 19, 2026</p>
      <div className="mt-8 flex items-start gap-3 rounded-2xl border border-brand/30 bg-brand-soft/60 p-5">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-brand" />
        <p className="text-[15px]">
          <strong>Your schemas and data stay on your device.</strong> SeedMill has no backend: it cannot see, store or share what you generate.
        </p>
      </div>
      <div className="mt-10 space-y-10">
        {sections.map((s) => (
          <section key={s.title}>
            <h2 className="text-xl font-semibold tracking-tight">{s.title}</h2>
            <div className="mt-3 space-y-3 leading-relaxed text-muted-foreground">
              {s.body.map((p) => (
                <p key={p}>{p}</p>
              ))}
              {s.title === "Cookies and local storage" ? <DesignNote /> : null}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
