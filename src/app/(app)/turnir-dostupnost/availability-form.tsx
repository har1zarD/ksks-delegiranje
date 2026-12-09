"use client";

import { startTransition, useActionState, useState, type ReactNode } from "react";
import { Check, Clock, Sun, X } from "lucide-react";
import { TimeField } from "@/components/date-picker";
import { Button, cx } from "@/components/ui";
import { DateTile } from "@/components/match-line";
import { formatDayHeading } from "@/lib/format";
import type { DayAvailability, Tournament } from "@/lib/data/tournaments";
import { saveAvailability, type AvailabilityState } from "./actions";

type Choice = "1" | "0";
type Hours = "dan" | "sati";
type Times = { from: string; to: string };

/** Opis izbora za dan, onako kako ga savez vidi */
function summary(c: Choice | undefined, h: Hours, t: Times) {
  if (c === "0") return { text: "Nisam dostupan", tone: "text-crest" };
  if (c !== "1") return { text: "Nije označeno", tone: "text-fg-faint" };
  if (h === "dan" || (!t.from && !t.to)) return { text: "Dostupan cijeli dan", tone: "text-mint" };
  return { text: `Dostupan ${t.from && t.to ? `${t.from}–${t.to}` : t.from ? `od ${t.from}` : `do ${t.to}`}`, tone: "text-mint" };
}

/** Segmentni izbor (radio): istaknut izabrani, boja po značenju */
function Segment({ name, value, checked, onChange, tone, children }: { name: string; value: string; checked: boolean; onChange: () => void; tone?: string; children: ReactNode }) {
  return (
    <label
      className={cx(
        "flex flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 text-[14px] font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-fg/30 sm:flex-none sm:py-1.5",
        checked ? cx("bg-panel-3 shadow-segment", tone ?? "text-fg") : "text-fg-muted hover:bg-panel-3/60 hover:text-fg",
      )}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} className="sr-only" />
      {children}
    </label>
  );
}

/** Za svaki dan turnira: dostupan / nisam dostupan; dostupan cijeli dan ili u određenoj satnici (od kad do kad) */
export function AvailabilityForm({ tournament, mine }: { tournament: Tournament; mine: DayAvailability[] }) {
  const [state, action, pending] = useActionState<AvailabilityState, FormData>(saveAvailability, {});
  const saved = new Map(mine.map((a) => [a.day, a]));
  const init = <T,>(f: (a: DayAvailability | undefined) => T) => Object.fromEntries(tournament.days.map((d) => [d, f(saved.get(d))])) as Record<string, T>;
  const [choice, setChoice] = useState(() => init<Choice | undefined>((a) => (a ? (a.available ? "1" : "0") : undefined)));
  // Dostupan: cijeli dan ili određena satnica (od–do); sačuvano vrijeme otvara satnicu
  const [hours, setHours] = useState(() => init<Hours>((a) => (a?.from || a?.to ? "sati" : "dan")));
  const [times, setTimes] = useState(() => init<Times>((a) => ({ from: a?.from ?? "", to: a?.to ?? "" })));
  const [dirty, setDirty] = useState(false);
  const marked = tournament.days.filter((d) => choice[d]).length;

  return (
    <form
      // onSubmit umjesto action={...}: React nakon form akcije resetuje formu, pa bi radio izbori u DOM-u
      // pali na početno stanje dok ekran (state) i dalje pokazuje izbor, i sljedeće čuvanje ne bi poslalo nijedan dan
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        setDirty(false);
        startTransition(() => action(data));
      }}
      onChange={() => setDirty(true)}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="tournament" value={tournament.id} />
      <ul className="flex flex-col gap-3">
        {tournament.days.map((day) => {
          const c = choice[day];
          const s = summary(c, hours[day], times[day]);
          const heading = formatDayHeading(day);
          return (
            <li
              key={day}
              className={cx(
                "overflow-hidden rounded-lg border border-l-4 bg-panel shadow-panel transition-colors",
                c === "1" ? "border-line border-l-mint" : c === "0" ? "border-line border-l-crest" : "border-line border-l-line-strong",
              )}
            >
              <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div className="flex min-w-0 items-center gap-3.5">
                  <DateTile iso={`${day}T12:00:00Z`} hideTime />
                  <div className="min-w-0">
                    <div className="text-[17px] font-semibold leading-tight tracking-[-0.01em]">{heading}</div>
                    <div className={cx("mt-1 text-[14px] font-medium", s.tone)}>{s.text}</div>
                  </div>
                </div>
                <div role="radiogroup" aria-label={`Dostupnost, ${heading}`} className="flex gap-0.5 rounded-lg bg-track p-[3px] sm:inline-flex">
                  <Segment name={`d_${day}`} value="1" checked={c === "1"} onChange={() => setChoice((p) => ({ ...p, [day]: "1" }))} tone="text-mint">
                    <Check className="size-4" aria-hidden="true" />
                    Dostupan
                  </Segment>
                  <Segment name={`d_${day}`} value="0" checked={c === "0"} onChange={() => setChoice((p) => ({ ...p, [day]: "0" }))} tone="text-crest">
                    <X className="size-4" aria-hidden="true" />
                    Nisam dostupan
                  </Segment>
                </div>
              </div>

              {c === "1" && (
                <div className="flex flex-col gap-3 border-t border-line bg-panel-2 px-4 py-3.5 sm:flex-row sm:items-end sm:gap-4 sm:px-5">
                  <div role="radiogroup" aria-label={`Satnica, ${heading}`} className="flex gap-0.5 self-stretch rounded-lg bg-track p-[3px] sm:self-end">
                    <Segment name={`t_${day}`} value="dan" checked={hours[day] === "dan"} onChange={() => setHours((p) => ({ ...p, [day]: "dan" }))}>
                      <Sun className="size-4" aria-hidden="true" />
                      Cijeli dan
                    </Segment>
                    <Segment name={`t_${day}`} value="sati" checked={hours[day] === "sati"} onChange={() => setHours((p) => ({ ...p, [day]: "sati" }))}>
                      <Clock className="size-4" aria-hidden="true" />
                      Određena satnica
                    </Segment>
                  </div>
                  {hours[day] === "sati" && (
                    <div className="grid flex-1 grid-cols-2 gap-3 sm:max-w-sm">
                      <TimeField
                        label="Od"
                        name={`od_${day}`}
                        step={900}
                        defaultValue={times[day].from}
                        placeholder="Od početka"
                        onChange={(v) => {
                          setTimes((p) => ({ ...p, [day]: { ...p[day], from: v } }));
                          setDirty(true);
                        }}
                      />
                      <TimeField
                        label="Do"
                        name={`do_${day}`}
                        step={900}
                        defaultValue={times[day].to}
                        placeholder="Do kraja"
                        onChange={(v) => {
                          setTimes((p) => ({ ...p, [day]: { ...p[day], to: v } }));
                          setDirty(true);
                        }}
                      />
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {/* Traka za čuvanje ostaje pri dnu ekrana (iznad donje navigacije na mobitelu) dok se lista skrola */}
      <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+72px)] z-20 mt-1 flex items-center justify-between gap-3 rounded-lg border border-line bg-panel/95 px-4 py-3 shadow-pop backdrop-blur sm:px-5 lg:bottom-4">
        <div className="min-w-0 text-[14px]">
          {state.error ? (
            <p role="alert" className="font-medium text-crest">
              {state.error}
            </p>
          ) : state.ok && !dirty ? (
            <p role="status" className="flex items-center gap-1.5 font-medium text-mint">
              <Check className="size-4 shrink-0" aria-hidden="true" />
              Dostupnost je sačuvana
            </p>
          ) : (
            <p className="text-fg-muted">
              <span className="font-semibold text-fg">
                {marked} od {tournament.days.length}
              </span>{" "}
              {tournament.days.length === 1 ? "dan označen" : "dana označeno"}
              {dirty && <span className="hidden sm:inline"> · nesačuvane izmjene</span>}
            </p>
          )}
        </div>
        <Button type="submit" disabled={pending} className="shrink-0">
          {pending ? "Čuvam…" : "Sačuvaj"}
        </Button>
      </div>
    </form>
  );
}
