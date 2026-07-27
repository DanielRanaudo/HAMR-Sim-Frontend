import { useState, type ReactNode } from "react";
import { ChevronIcon } from "./icons";

interface PanelProps {
  title: ReactNode;
  /** Right-aligned header controls (buttons, chips). Ignored when collapsible. */
  actions?: ReactNode;
  /** Render a collapse toggle in the header. */
  collapsible?: boolean;
  defaultOpen?: boolean;
  /** Visually emphasize the card (used for the command deck). */
  primary?: boolean;
  children: ReactNode;
}

/**
 * Unified card chrome for every sidebar section — one source of truth for the
 * header, hairline, padding, and optional collapse behavior. Keeps the rail
 * visually consistent instead of each panel hand-rolling its own box.
 */
export function Panel({ title, actions, collapsible, defaultOpen = true, primary, children }: PanelProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className={`panel${primary ? " panel--primary" : ""}`}>
      <header className="panel__head">
        {collapsible ? (
          <button
            className="panel__toggle"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
          >
            <h2 className="panel__title">{title}</h2>
            <ChevronIcon className="panel__chevron" size={16} />
          </button>
        ) : (
          <>
            <h2 className="panel__title">{title}</h2>
            {actions && <div className="panel__actions">{actions}</div>}
          </>
        )}
      </header>
      {(!collapsible || open) && <div className="panel__body">{children}</div>}
    </section>
  );
}
