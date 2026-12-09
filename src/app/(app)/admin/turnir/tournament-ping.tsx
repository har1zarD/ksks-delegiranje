"use client";

import { useRef, useState, useTransition } from "react";
import { BellRing, Send, X } from "lucide-react";
import { Button, buttonClass, cx } from "@/components/ui";
import { pingTournament, type TournamentPingState } from "./actions";

export type PingPerson = { id: string; name: string; role: string; responded: boolean };

/**
 * "Pingaj": email sudijama i pomoćnim sudijama da uđu u aplikaciju i unesu dostupnost za turnir.
 * Svi su označeni; "Samo bez unosa" ostavlja označene one koji još nisu unijeli dostupnost.
 */
export function TournamentPing({ tournamentId, people, open }: { tournamentId: string; people: PingPerson[]; open: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<TournamentPingState | null>(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(people.map((p) => p.id)));
  const done = result && !result.error;

  return (
    <>
      <button
        type="button"
        disabled={!open || people.length === 0}
        title={open ? undefined : "Prvo otvori unos dostupnosti"}
        onClick={() => {
          setResult(null);
          setSelected(new Set(people.map((p) => p.id)));
          dialog.current?.showModal();
        }}
        className={buttonClass("secondary")}
      >
        <BellRing className="size-4" aria-hidden="true" />
        Pingaj sve ({people.length})
      </button>

      <dialog
        ref={dialog}
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto w-[min(520px,calc(100vw-32px))] rounded-lg border border-line bg-panel p-0 text-fg shadow-pop backdrop:bg-overlay backdrop:backdrop-blur-[2px]"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => setResult(await pingTournament(tournamentId, [...selected])));
          }}
          className="flex flex-col gap-4 p-5 sm:p-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-[20px] font-semibold leading-tight">Pingaj za dostupnost</h2>
              <p className="mt-1 text-[14px] text-fg-muted">Označeni dobijaju email s danima turnira i linkom da u aplikaciji unesu od kad do kad su dostupni.</p>
            </div>
            <button type="button" onClick={() => dialog.current?.close()} aria-label="Zatvori" className="-m-2.5 rounded-md p-2.5 text-fg-faint transition-colors hover:bg-panel-2 hover:text-fg">
              <X className="size-5" />
            </button>
          </div>

          {!done && (
            <div className="flex flex-wrap gap-2 text-[13px]">
              <button type="button" onClick={() => setSelected(new Set(people.map((p) => p.id)))} className="rounded-md border border-line px-2.5 py-1 font-medium text-fg-muted hover:bg-panel-2 hover:text-fg">
                Svi
              </button>
              <button
                type="button"
                onClick={() => setSelected(new Set(people.filter((p) => !p.responded).map((p) => p.id)))}
                className="rounded-md border border-line px-2.5 py-1 font-medium text-fg-muted hover:bg-panel-2 hover:text-fg"
              >
                Samo bez unosa ({people.filter((p) => !p.responded).length})
              </button>
              <button type="button" onClick={() => setSelected(new Set())} className="rounded-md border border-line px-2.5 py-1 font-medium text-fg-muted hover:bg-panel-2 hover:text-fg">
                Niko
              </button>
            </div>
          )}

          <ul className="max-h-[50vh] divide-y divide-line overflow-y-auto rounded-lg border border-line">
            {people.map((p) => (
              <li key={p.id}>
                <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5">
                  <input
                    type="checkbox"
                    checked={selected.has(p.id)}
                    disabled={Boolean(done)}
                    onChange={(e) =>
                      setSelected((s) => {
                        const n = new Set(s);
                        if (e.target.checked) n.add(p.id);
                        else n.delete(p.id);
                        return n;
                      })
                    }
                    className="size-4 shrink-0 accent-fg"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">{p.name}</span>
                    <span className="block text-[13px] text-fg-muted">{p.role}</span>
                  </span>
                  <span className={cx("shrink-0 text-[12px] font-medium", p.responded ? "text-mint" : "text-fg-faint")}>{p.responded ? "Unio" : "Bez unosa"}</span>
                </label>
              </li>
            ))}
          </ul>

          {result && (
            <p role="status" className={cx("text-[13px]", result.error ? "text-crest" : "text-fg-muted")}>
              {result.error ?? `Email poslan na ${result.people} ${result.people === 1 ? "adresu" : "adresa"}.`}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => dialog.current?.close()}>
              {done ? "Zatvori" : "Odustani"}
            </Button>
            {!done && (
              <Button type="submit" disabled={pending || selected.size === 0}>
                <Send className="size-4" />
                {pending ? "Šaljem…" : `Pošalji email (${selected.size})`}
              </Button>
            )}
          </div>
        </form>
      </dialog>
    </>
  );
}
