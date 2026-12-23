"use client";
import { Search } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useEffect, useState } from "react";
import { plural } from "@/i18n";
import { anchorOf, faqGroups } from "@/lib/faq";
import { useSay } from "@/lib/hooks";

const plain = (text: string): string => text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** The answers, with a field that looks like the address bar of a browser. */
export function Answers() {
  const say = useSay();
  const [typed, setTyped] = useState("");
  const wanted = plain(useDeferredValue(typed)).split(/\s+/).filter(Boolean);
  // An address can lead to one answer: that one is open then.
  useEffect(() => {
    const show = () => {
      const answer = document.getElementById(location.hash.slice(1));
      if (!(answer instanceof HTMLDetailsElement)) return;
      answer.open = true;
      answer.scrollIntoView({ block: "center" });
    };
    show();
    window.addEventListener("hashchange", show);
    return () => window.removeEventListener("hashchange", show);
  }, []);
  // Looks in the words on the screen, so it works in every language.
  const groups = faqGroups.map(({ title, answers }) => ({ title, answers: answers.filter(({ q, a }) => wanted.every((word) => plain(`${say(q)} ${say(a)}`).includes(word))) })).filter(({ answers }) => answers.length);
  const count = groups.reduce((sum, { answers }) => sum + answers.length, 0);
  return (
    <>
      <label className="find">
        <Search size={20} aria-hidden="true" />
        <input type="search" value={typed} placeholder="Search the answers" aria-label="Search the answers" data-search-field="" autoComplete="off" onChange={(event) => setTyped(event.currentTarget.value)} />
        <span role="status" translate="no">
          {wanted.length ? plural(count, "{count} answer", "{count} answers") : ""}
        </span>
      </label>
      {groups.map(({ title, answers }) => (
        <section key={title} className="answers">
          <h2>{title}</h2>
          <div>
            {answers.map(({ q, a }) => (
              <details key={q} id={anchorOf(q)} open={wanted.length > 0 || undefined}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
      ))}
      {count ? null : (
        <div className="nothing">
          <p>Nothing in the answers matches that. Try another word.</p>
          <Link href="/generator/">Open the generator</Link>
        </div>
      )}
    </>
  );
}
