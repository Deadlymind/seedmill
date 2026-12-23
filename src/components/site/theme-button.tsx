"use client";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useId } from "react";
import { useMounted } from "@/lib/hooks";
import { closeFlyout, Flyout } from "./flyout";

const themes = [
  { id: "light", name: "Light", Icon: Sun },
  { id: "dark", name: "Dark", Icon: Moon },
  { id: "system", name: "System", Icon: Monitor },
] as const;

export function ThemeButton() {
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();
  const group = useId();
  return (
    <Flyout
      className="icon-button theme-button"
      label="Change theme"
      title="Change theme"
      button={
        <>
          <Sun size={20} aria-hidden="true" />
          <Moon size={20} aria-hidden="true" />
        </>
      }
    >
      {themes.map(({ id, name, Icon }) => (
        <label
          key={id}
          className="choice"
          onClick={(event) => {
            // A click means "this one". Somebody on the arrow keys is still looking, so the sheet stays.
            if (event.detail > 0) closeFlyout(event.currentTarget);
          }}
        >
          <input type="radio" className="unseen" name={group} checked={mounted && (theme ?? "system") === id} onChange={() => setTheme(id)} />
          <Icon size={18} aria-hidden="true" />
          <span>{name}</span>
        </label>
      ))}
    </Flyout>
  );
}
