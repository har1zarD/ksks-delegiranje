"use client";

import { useRef, useState, type ReactNode } from "react";
import { Check, Clock, LoaderCircle, Sun, X } from "lucide-react";
import { TimeField } from "@/components/date-picker";
import { buttonClass, cx } from "@/components/ui";
import { DateTile } from "@/components/match-line";
import { formatDayHeading } from "@/lib/format";
import type { DayAvailability, Tournament } from "@/lib/data/tournaments";
import { saveDay } from "./actions";

type Hours = "dan" | "sati";
/** Izbor za jedan dan; dan bez izbora još nije označen */
type Entry = { available: boolean; hours: Hours; from: string; to: string };
/** Stanje čuvanja jednog dana; retry = ima smisla pokušati isto ponovo (greška servera ili mreže) */
type Sync = { state: "saving" } | { state: "saved" } | { state: "error"; message: string; retry?: boolean };

const SAVED: Sync = { state: "saved" };

/** Sačuvano vrijeme otvara satnicu */
const fromSaved = (a?: DayAvailability): Entry | undefined => a && { available: a.available, hours: a.from || a.to ? "sati" : "dan", from: a.from ?? "", to: a.to ?? "" };

/** Opis izbora za dan, onako kako ga savez vidi */
function summary(e?: Entry) {
  if (!e) return { text: "Još nije označeno", tone: "text-amber-ink" };
  if (!e.available) return { text: "Ne mogu", tone: "text-crest" };
  if (e.hours === "dan" || (!e.from && !e.to)) return { text: "Mogu cijeli dan", tone: "text-mint" };
  return { text: `Mogu ${e.from && e.to ? `${e.from}–${e.to}` : e.from ? `od ${e.from}` : `do ${e.to}`}`, tone: "text-mint" };
}

/** Segmentni izbor (radio): istaknut izabrani, boja po značenju */
function Segment({ name, checked, onChange, tone, children }: { name: string; checked: boolean; onChange: () => void; tone?: string; children: ReactNode }) {
  return (
    <label
      className={cx(
        "flex flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2.5 text-[14px] font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-fg/30 sm:flex-none sm:py-1.5",
        checked ? cx("bg-panel-3 shadow-segment", tone ?? "text-fg") : "text-fg-muted hover:bg-panel-3/60 hover:text-fg",
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onChange} className="sr-only" />
      {children}
    </label>
  );
}

/**
 * Za svaki dan turnira: mogu / ne mogu; mogu cijeli dan ili samo dio dana (od kad do kad).
 * Svaki dodir se odmah čuva za taj dan i kartica pokaže "Sačuvano"; nema dugmeta "Sačuvaj".
 */
export function AvailabilityForm({ tournament, mine }: { tournament: Tournament; mine: DayAvailability[] }) {
  const [entries, setEntries] = useState(() => {
    const saved = new Map(mine.map((a) => [a.day, a]));
    return Object.fromEntries(tournament.days.map((d) => [d, fromSaved(saved.get(d))]));
  });
  const [sync, setSync] = useState<Record<string, Sync | undefined>>(() => Object.fromEntries(mine.map((a) => [a.day, SAVED])));
  // Redni broj zadnjeg čuvanja po danu: odgovor starijeg zahtjeva ne smije prepisati stanje novijeg
  const seq = useRef<Record<string, number>>({});

  const persist = async (day: string, entry: Entry) => {
    const part = entry.available && entry.hours === "sati";
    const data = { available: entry.available, from: part ? entry.from : "", to: part ? entry.to : "" };
    const n = (seq.current[day] = (seq.current[day] ?? 0) + 1);
    const show = (s: Sync) => {
      if (seq.current[day] === n) setSync((p) => ({ ...p, [day]: s }));
    };
    if (data.from && data.to && data.to <= data.from) return show({ state: "error", message: "Vrijeme „do“ mora biti poslije vremena „od“. Ispravi satnicu." });

    show({ state: "saving" });
    let error: string | undefined;
    try {
      error = (await saveDay(tournament.id, day, data)).error;
    } catch {
      error = "Nije sačuvano. Provjeri internet pa pokušaj ponovo.";
    }
    show(error ? { state: "error", message: error, retry: true } : SAVED);
  };

  const update = (day: string, patch: Partial<Entry>) => {
    const next: Entry = { available: true, hours: "dan", from: "", to: "", ...entries[day], ...patch };
    setEntries((p) => ({ ...p, [day]: next }));
    void persist(day, next);
  };

  const total = tournament.days.length;
  const marked = tournament.days.filter((d) => entries[d]).length;
  const left = total - marked;
  const states = tournament.days.map((d) => sync[d]?.state);

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {tournament.days.map((day) => {
          const entry = entries[day];
          const st = sync[day];
          const s = summary(entry);
          const heading = formatDayHeading(day);
          const id = `${tournament.id}-${day}`;
          return (
            <li
              key={day}
              className={cx(
                "overflow-hidden rounded-lg border border-l-4 border-line bg-panel shadow-panel transition-colors",
                !entry ? "border-l-amber" : entry.available ? "border-l-mint" : "border-l-crest",
              )}
            >
              <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div className="flex min-w-0 items-center gap-3.5">
                  <DateTile iso={`${day}T12:00:00Z`} hideTime />
                  <div className="min-w-0">
                    <div className="text-[17px] font-semibold leading-tight tracking-[-0.01em]">{heading}</div>
                    <div aria-live="polite" className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[14px] font-medium">
                      <span className={s.tone}>{s.text}</span>
                      {st?.state === "saving" && (
                        <span className="inline-flex items-center gap-1 text-fg-muted">
                          <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                          Čuvam…
                        </span>
                      )}
                      {st?.state === "saved" && (
                        <span className="inline-flex items-center gap-1 text-fg-muted">
                          <Check className="size-3.5 text-mint" aria-hidden="true" />
                          Sačuvano
                        </span>
                      )}
                      {st?.state === "error" && <span className="text-crest">Nije sačuvano</span>}
                    </div>
                  </div>
                </div>
                <div role="radiogroup" aria-label={`Dostupnost, ${heading}`} className="flex gap-0.5 rounded-lg bg-track p-[3px] sm:inline-flex">
                  <Segment name={`${id}-d`} checked={entry?.available === true} onChange={() => update(day, { available: true })} tone="text-mint">
                    <Check className="size-4" aria-hidden="true" />
                    Mogu
                  </Segment>
                  <Segment name={`${id}-d`} checked={entry?.available === false} onChange={() => update(day, { available: false })} tone="text-crest">
                    <X className="size-4" aria-hidden="true" />
                    Ne mogu
                  </Segment>
                </div>
              </div>

              {entry?.available && (
                <div className="flex flex-col gap-3 border-t border-line bg-panel-2 px-4 py-3.5 sm:flex-row sm:items-end sm:gap-4 sm:px-5">
                  <div role="radiogroup" aria-label={`Satnica, ${heading}`} className="flex gap-0.5 self-stretch rounded-lg bg-track p-[3px] sm:self-end">
                    <Segment name={`${id}-t`} checked={entry.hours === "dan"} onChange={() => update(day, { hours: "dan" })}>
                      <Sun className="size-4" aria-hidden="true" />
                      Cijeli dan
                    </Segment>
                    <Segment name={`${id}-t`} checked={entry.hours === "sati"} onChange={() => update(day, { hours: "sati" })}>
                      <Clock className="size-4" aria-hidden="true" />
                      Samo dio dana
                    </Segment>
                  </div>
                  {entry.hours === "sati" && (
                    <div className="grid flex-1 grid-cols-2 gap-3 sm:max-w-sm">
                      <TimeField label="Mogu od" name={`${id}-od`} step={900} defaultValue={entry.from} placeholder="Od početka" onChange={(v) => update(day, { from: v })} />
                      <TimeField label="Mogu do" name={`${id}-do`} step={900} defaultValue={entry.to} placeholder="Do kraja" onChange={(v) => update(day, { to: v })} />
                    </div>
                  )}
                </div>
              )}

              {st?.state === "error" && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-crest/25 bg-crest/[0.06] px-4 py-3 text-[14px] font-medium text-crest sm:px-5">
                  <span>{st.message}</span>
                  {st.retry && entry && (
                    <button type="button" onClick={() => void persist(day, entry)} className={buttonClass("secondary")}>
                      Pokušaj ponovo
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {/* Ukupno stanje turnira: šta je sačuvano i šta još treba označiti */}
      <p
        role="status"
        className={cx(
          "flex items-start gap-2 rounded-lg border px-4 py-3 text-[14px] font-medium sm:px-5",
          states.includes("error")
            ? "border-crest/25 bg-crest/[0.06] text-crest"
            : states.includes("saving")
              ? "border-line bg-panel text-fg-muted"
              : left > 0
                ? "border-amber/40 bg-amber/15 text-amber-ink"
                : "border-mint/30 bg-mint/[0.08] text-mint",
        )}
      >
        {states.includes("error") ? (
          "Nešto nije sačuvano. Pogledaj crvenu poruku kod dana."
        ) : states.includes("saving") ? (
          <>
            <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin" aria-hidden="true" />
            Čuvam…
          </>
        ) : left > 0 ? (
          marked === 0 ? (
            "Kod svakog dana dodirni Mogu ili Ne mogu. Čuva se odmah, ne treba ništa potvrđivati."
          ) : (
            `Sačuvano ${marked} od ${total}. Označi još ${left} ${left === 1 ? "dan" : "dana"}.`
          )
        ) : (
          <>
            <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Sve je sačuvano i savez vidi tvoj unos. Možeš ga mijenjati dok je unos otvoren.
          </>
        )}
      </p>
    </div>
  );
}
