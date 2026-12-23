import type { Metadata } from "next";
import { SavedWork } from "@/components/site/saved-work";
import { DesignNote } from "@/design/DesignSwitch";
import "@/styles/reading.css";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "SeedMill generates mock data entirely in your browser. No uploads, no accounts, no database and no tracking.",
  alternates: { canonical: "/privacy/" },
};

const sections: { title: string; body: string[]; cookie?: boolean }[] = [
  {
    title: "What happens when you generate data",
    body: [
      "SeedMill never receives your schemas or the data you generate. Everything is produced by code running inside your own browser tab. There are no servers that generate data, no database and no user accounts.",
      "Rows are created on your device, in a background thread (a Web Worker), from the schema and the seed. Files are saved through your browser's normal download mechanism, or written directly into a file you choose if you use \"Save straight to disk\".",
    ],
  },
  {
    title: "What happens to a schema or sample you paste",
    body: [
      "SeedMill reads it in your browser tab to find out which fields would grow it. From a sample with rows it takes the name and kind of each column, the smallest and largest numbers and dates, the pattern of codes, and the few values that keep repeating, such as the words in a status column. These become part of your schema. Whole rows are never kept.",
      "So a share link or a schema file made from a sample holds those ranges, patterns and repeated values too. Look at the settings of the fields before you pass it on.",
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
    cookie: true,
    body: [
      "SeedMill does not use tracking or advertising cookies.",
      "Your browser remembers your language, your theme, the schema you are working on together with your export settings, the garden on the home page, and any schemas you save by name. After the first visit it also keeps a copy of the app itself, so that it opens without a connection. None of it leaves your device. You can delete your work at the top of this page, and everything else in your browser settings.",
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
    body: ["SeedMill writes to your clipboard only when you copy something, and sees what is in it only when you paste. A file you open is read in your browser and is not uploaded."],
  },
  {
    title: "Third parties",
    body: [
      "No third-party analytics, advertising or tracking scripts are loaded by the application. The open-source libraries it uses are bundled with the site and run locally.",
      "When you send a file to another Loadout app, it goes straight from this browser tab to the new one.",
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
    <div className="reading">
      <h1>Privacy policy</h1>
      <p className="lead">
        <strong>Your schemas and data stay on your device.</strong> <span>SeedMill has no backend: it cannot see, store or share what you generate.</span>
      </p>
      <SavedWork />
      {sections.map(({ title, body, cookie }) => (
        <section key={title} className="answers">
          <h2>{title}</h2>
          <div>
            {body.map((text) => (
              <p key={text}>{text}</p>
            ))}
            {cookie ? <DesignNote /> : null}
          </div>
        </section>
      ))}
      <p className="quiet">Last updated: December 23, 2026</p>
    </div>
  );
}
