"use client";

import { useActionState, useState } from "react";
import { Check, X } from "lucide-react";
import { TimeField } from "@/components/date-picker";
import { Button, cx } from "@/components/ui";
import { DateTile } from "@/components/match-line";
import { formatDate, formatDayHeading } from "@/lib/format";
import type { DayAvailability, Tournament } from "@/lib/data/tournaments";
import { saveAvailability, type AvailabilityState } from "./actions";

/** Za svaki dan turnira: dostupan / nisam dostupan; dostupan cijeli dan ili u određenoj satnici (od kad do kad) */
export function AvailabilityForm({ tournament, mine }: { tournament: Tournament; mine: DayAvailability[] }) {
  const [state, action, pending] = useActionState<AvailabilityState, FormData>(saveAvailability, {});
  const saved = new Map(mine.map((a) => [a.day, a]));
  const [choice, setChoice] = useState<Record<string, "1" | "0" | undefined>>(() =>
    Object.fromEntries(tournament.days.map((d) => [d, saved.has(d) ? (saved.get(d)!.available ? "1" : "0") : undefined])),
  );
  // Dostupan: cijeli dan ili određena satnica (od–do); sačuvano vrijeme otvara satnicu
  const [hours, setHours] = useState<Record<string, "dan" | "sati">>(() =>
    Object.fromEntries(tournament.days.map((d) => [d, saved.get(d)?.from || saved.get(d)?.to ? "sati" : "dan"])),
  );
  const [dirty, setDirty] = useState(false);

  return (
    <form action={action} onChange={() => setDirty(true)} onSubmit={() => setDirty(false)} className="flex flex-col gap-4">
      <input type="hidden" name="tournament" value={tournament.id} />
      <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel shadow-panel">
        {tournament.days.map((day) => {
          const c = choice[day];
          const a = saved.get(day);
          return (
            <li key={day} className="flex flex-col gap-3 px-4 py-4 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <DateTile iso={`${day}T12:00:00Z`} hideTime />
                  <div className="min-w-0">
                    <div className="text-[17px] font-semibold leading-tight">{formatDayHeading(day)}</div>
                    <div className="mt-0.5 text-[13px] text-fg-muted">{formatDate(day)}</div>
                  </div>
                </div>
                <div role="radiogroup" aria-label={`Dostupnost, ${formatDayHeading(day)}`} className="inline-flex gap-0.5 rounded-lg bg-track p-[3px]">
                  {(
                    [
                      { value: "1", label: "Dostupan", Icon: Check },
                      { value: "0", label: "Nisam dostupan", Icon: X },
                    ] as const
                  ).map(({ value, label, Icon }) => (
                    <label
                      key={value}
                      className={cx(
                        "flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 text-[14px] font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-fg/30 sm:py-1.5",
                        c === value
                          ? value === "1"
                            ? "bg-panel-3 text-mint shadow-segment"
                            : "bg-panel-3 text-crest shadow-segment"
                          : "text-fg-muted hover:bg-panel-3/60 hover:text-fg",
                      )}
                    >
                      <input type="radio" name={`d_${day}`} value={value} checked={c === value} onChange={() => setChoice((p) => ({ ...p, [day]: value }))} className="sr-only" />
                      <Icon className="size-4" aria-hidden="true" />
                      {label}
                    </label>
                  ))}
                </div>
              </div>
              {c === "1" && (
                <div className="flex flex-col gap-3">
                  <div role="radiogroup" aria-label={`Satnica, ${formatDayHeading(day)}`} className="flex flex-wrap gap-x-5 gap-y-2">
                    {(
                      [
                        { value: "dan", label: "Cijeli dan" },
                        { value: "sati", label: "Određena satnica" },
                      ] as const
                    ).map((o) => (
                      <label key={o.value} className="flex cursor-pointer items-center gap-2 text-[15px]">
                        <input
                          type="radio"
                          name={`t_${day}`}
                          value={o.value}
                          checked={hours[day] === o.value}
                          onChange={() => setHours((p) => ({ ...p, [day]: o.value }))}
                          className="size-[18px] shrink-0 accent-[var(--brand)]"
                        />
                        {o.label}
                      </label>
                    ))}
                  </div>
                  {hours[day] === "sati" && (
                    <div className="grid grid-cols-2 gap-3 sm:max-w-md">
                      <TimeField label="Od" name={`od_${day}`} step={900} defaultValue={a?.from ?? ""} placeholder="Npr. 09:00" hint="Prazno = od početka dana" onChange={() => setDirty(true)} />
                      <TimeField label="Do" name={`do_${day}`} step={900} defaultValue={a?.to ?? ""} placeholder="Npr. 17:00" hint="Prazno = do kraja dana" onChange={() => setDirty(true)} />
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Čuvam…" : "Sačuvaj dostupnost"}
        </Button>
        {state.error ? (
          <p role="alert" className="text-[14px] text-crest">
            {state.error}
          </p>
        ) : (
          state.ok && !dirty && (
            <p role="status" className="text-[14px] text-fg-muted">
              Dostupnost je sačuvana.
            </p>
          )
        )}
      </div>
    </form>
  );
}
