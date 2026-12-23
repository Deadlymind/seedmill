"use client";
import { Dices } from "lucide-react";
import { useId, useState } from "react";
import { Flower } from "@/components/plants/flower";
import { t } from "@/i18n";
import { isolate } from "@/lib/format";
import { FIRST_GARDEN } from "@/lib/garden";
import { checksumCode } from "@/lib/seedmill/checksum";
import { randomSeed } from "@/lib/seedmill/rng";
import { useLocale } from "@/use-locale";

/** The label at the head of the bed: the seed, and the flower that only this garden grows. */
export function SeedLabel({ seed, sum, onSeed }: { seed: string; sum: number; onSeed: (seed: string, typed: boolean) => void }) {
  useLocale();
  const id = useId();
  /** What stood here before the dice were thrown. Somebody may have typed it. */
  const [last, setLast] = useState("");
  const back = last && last !== seed ? last : FIRST_GARDEN.seed;
  return (
    <div className="seed-label">
      <div className="seed-flower" role="img" aria-label={t("Flower of this garden, number {code}", { code: checksumCode(sum) })}>
        <Flower key={sum} sum={sum} />
        <span className="numbers" translate="no" aria-hidden="true">
          {checksumCode(sum)}
        </span>
      </div>
      <div className="seed-words">
        <label className="label" htmlFor={id}>
          Seed
        </label>
        <input id={id} className="field" value={seed} maxLength={64} spellCheck={false} autoComplete="off" autoCapitalize="off" onChange={(event) => onSeed(event.currentTarget.value, true)} />
        <button
          type="button"
          className="btn small"
          onClick={() => {
            setLast(seed);
            onSeed(randomSeed(), false);
          }}
        >
          <Dices size={18} aria-hidden="true" />
          New seed
        </button>
        {seed === back ? (
          <p>The same garden always grows this flower and these rows. Change the seed and come back.</p>
        ) : (
          <p>
            <button type="button" className="linklike" onClick={() => onSeed(back, false)}>
              {t("Back to {seed}", { seed: isolate(back) })}
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
