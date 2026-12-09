"use client";

import { useActionState, useRef, useState } from "react";
import { Pencil, Plus, X } from "lucide-react";
import { DateField } from "@/components/date-picker";
import { Button, Field } from "@/components/ui";
import { addDays } from "@/lib/format";
import { saveTournament, type TournamentState } from "./actions";

/** Naziv turnira i dani (dodaju se i uklanjaju po jedan; mogu biti i dani s razmakom) */
export function TournamentForm({ tournament, today, onDone }: { tournament?: { id: string; name: string; days: string[] }; today: string; onDone?: () => void }) {
  // Ključ svakog dana ostaje isti kad se drugi ukloni, da polje ne izgubi izabrani datum
  const [days, setDays] = useState(() => (tournament?.days ?? [""]).map((value, key) => ({ key, value })));
  const nextKey = useRef(days.length);
  const [state, action, pending] = useActionState<TournamentState, FormData>(async (prev, fd) => {
    const r = await saveTournament(prev, fd);
    if (!r.error) {
      // Nova forma kreće ispočetka s jednim praznim danom
      if (!tournament) setDays([{ key: nextKey.current++, value: "" }]);
      onDone?.();
    }
    return r;
  }, {});

  const addDay = () => {
    const last = [...days].reverse().find((d) => d.value)?.value;
    setDays((p) => [...p, { key: nextKey.current++, value: last ? addDays(last, 1) : "" }]);
  };

  return (
    // key: nova forma se isprazni nakon uspješnog unosa
    <form key={tournament ? undefined : state.ok} action={action} className="flex flex-col gap-4 rounded-lg border border-line bg-panel px-4 py-5 shadow-panel sm:px-5">
      {tournament && <input type="hidden" name="id" value={tournament.id} />}
      <Field label="Naziv turnira" name="name" required defaultValue={tournament?.name} placeholder="Npr. Turnir mladih košarkaša Sarajevo 2026" />
      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-medium text-fg-muted">Dani turnira</span>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {days.map((d, i) => (
            <div key={d.key} className="flex items-end gap-1.5">
              <DateField
                label={`${i + 1}. dan`}
                name="day"
                required
                min={tournament ? undefined : today}
                defaultValue={d.value}
                onChange={(v) => setDays((p) => p.map((x) => (x.key === d.key ? { ...x, value: v } : x)))}
                className="flex-1"
              />
              {days.length > 1 && (
                <button
                  type="button"
                  onClick={() => setDays((p) => p.filter((x) => x.key !== d.key))}
                  aria-label={`Ukloni ${i + 1}. dan`}
                  className="grid size-11 shrink-0 place-items-center rounded-lg text-fg-faint transition-colors hover:bg-panel-2 hover:text-crest sm:size-10"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
          ))}
        </div>
        <div>
          <Button type="button" variant="secondary" onClick={addDay}>
            <Plus className="size-4" />
            Dodaj dan
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <Button type="submit" disabled={pending}>
          {pending ? "Čuvam…" : tournament ? "Sačuvaj izmjene" : "Dodaj turnir"}
        </Button>
        {onDone && (
          <Button type="button" variant="plain" onClick={onDone}>
            Odustani
          </Button>
        )}
        {state.error && (
          <p role="alert" className="text-[14px] text-crest">
            {state.error}
          </p>
        )}
      </div>
    </form>
  );
}

/** "Uredi": forma postojećeg turnira se otvara na mjestu */
export function EditTournament({ tournament, today }: { tournament: { id: string; name: string; days: string[] }; today: string }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        <Pencil className="size-4" />
        Uredi
      </Button>
    );
  }
  return (
    <div className="basis-full">
      <TournamentForm tournament={tournament} today={today} onDone={() => setOpen(false)} />
    </div>
  );
}
