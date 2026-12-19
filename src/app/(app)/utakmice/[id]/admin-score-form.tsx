"use client";

import { TeamName } from "@/components/team-name";
import { useActionState, useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { confirmSubmit } from "@/components/confirm";
import { Button } from "@/components/ui";
import { periodLabel, periodShort } from "@/lib/format";
import { saveAdminScore, type AdminScoreState } from "./actions";

type Pair = { home: string; away: string };

const EMPTY: Pair = { home: "", away: "" };
const GRID = "grid grid-cols-[2.75rem_1fr_1fr_2.5rem] items-center gap-2 px-3 py-2 sm:grid-cols-[8rem_1fr_1fr_2.5rem] sm:px-4";
const INPUT =
  "scoreboard h-14 w-full min-w-0 whitespace-nowrap rounded-md bg-panel-2 text-center text-[28px] font-semibold text-fg outline-none [appearance:textfield] placeholder:text-fg-faint focus:ring-2 focus:ring-brand read-only:bg-transparent read-only:focus:ring-0 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

/**
 * Savez ručno upisuje rezultat: po četvrtinama (s produžecima), pa je konačni rezultat njihov zbir,
 * ili samo konačni rezultat kad su četvrtine prazne. Utakmica postaje završena i ulazi u bilten kola.
 */
export function AdminScoreForm({
  matchId,
  homeName,
  awayName,
  homeLogoUrl,
  awayLogoUrl,
  periods,
  home,
  away,
}: {
  matchId: string;
  homeName: string;
  awayName: string;
  homeLogoUrl: string | null;
  awayLogoUrl: string | null;
  /** Već upisane četvrtine i produžeci */
  periods: { period: number; home_points: number; away_points: number }[];
  /** Već upisan konačni rezultat */
  home: number | null;
  away: number | null;
}) {
  const [state, action, pending] = useActionState<AdminScoreState, FormData>(saveAdminScore, {});
  const [rows, setRows] = useState<Pair[]>(() => {
    const count = Math.max(4, ...periods.map((p) => p.period));
    return Array.from({ length: count }, (_, i) => {
      const p = periods.find((x) => x.period === i + 1);
      return p ? { home: String(p.home_points), away: String(p.away_points) } : EMPTY;
    });
  });
  const [final, setFinal] = useState<Pair>(() => (periods.length === 0 && home != null && away != null ? { home: String(home), away: String(away) } : EMPTY));

  const byQuarters = rows.some((r) => r.home !== "" || r.away !== "");
  const sum = rows.reduce((t, r) => ({ home: t.home + Number(r.home || 0), away: t.away + Number(r.away || 0) }), { home: 0, away: 0 });
  const total: Pair = byQuarters ? { home: String(sum.home), away: String(sum.away) } : final;
  const entered = home != null;

  function number(value: string) {
    return value === "" || /^\d{1,3}$/.test(value);
  }

  function update(index: number, side: keyof Pair, value: string) {
    if (!number(value)) return;
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, [side]: value } : r)));
  }

  return (
    <form
      action={action}
      onSubmit={confirmSubmit(() => ({
        title: entered ? "Ispraviti rezultat?" : "Upisati rezultat?",
        message: `${homeName} ${total.home || "?"} : ${total.away || "?"} ${awayName}${byQuarters ? ` (${rows.map((r) => `${r.home}:${r.away}`).join(", ")})` : ""}. Utakmica postaje završena i ulazi u bilten.`,
        confirmLabel: entered ? "Ispravi" : "Upiši",
      }))}
      className="flex flex-col gap-4"
    >
      <p className="text-[14px] text-fg-muted">
        Upiši poene po četvrtinama, pa se konačni rezultat računa sam. Ako četvrtine nisu poznate, ostavi ih prazne i upiši samo konačni rezultat.
      </p>
      <input type="hidden" name="match_id" value={matchId} />
      <input type="hidden" name="periods" value={rows.length} />
      <div className="rounded-lg border border-line">
        <div className={`${GRID} border-b border-line text-[12px] font-semibold text-fg-faint`}>
          <span aria-hidden />
          <TeamName name={homeName} logoUrl={homeLogoUrl} className="flex-col justify-center sm:flex-row" />
          <TeamName name={awayName} logoUrl={awayLogoUrl} className="flex-col justify-center sm:flex-row" />
          <span aria-hidden />
        </div>
        <ul className="divide-y divide-line">
          {rows.map((r, i) => {
            const period = i + 1;
            return (
              <li key={period} className={GRID}>
                <span className="scoreboard whitespace-nowrap text-[20px] font-semibold text-fg-muted sm:hidden">{periodShort(period)}</span>
                <span className="hidden text-[15px] font-semibold text-fg-muted sm:block">{periodLabel(period)}</span>
                {(["home", "away"] as const).map((side) => (
                  <input
                    key={side}
                    name={`${side}_${period}`}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={200}
                    aria-label={`${periodLabel(period)}, ${side === "home" ? homeName : awayName}`}
                    value={r[side]}
                    placeholder="–"
                    onChange={(e) => update(i, side, e.target.value)}
                    onFocus={(e) => e.target.select()}
                    className={INPUT}
                  />
                ))}
                {period > 4 && period === rows.length ? (
                  <button
                    type="button"
                    aria-label={`Ukloni ${periodLabel(period)}`}
                    onClick={() => setRows((prev) => prev.slice(0, -1))}
                    className="grid size-10 place-items-center rounded-md text-fg-muted hover:bg-panel-2 hover:text-fg"
                  >
                    <X className="size-4" />
                  </button>
                ) : (
                  <span aria-hidden />
                )}
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-3 py-2 sm:px-4">
          {rows.length < 12 && (
            <button
              type="button"
              onClick={() => setRows((prev) => [...prev, EMPTY])}
              className="inline-flex h-10 items-center gap-1.5 text-[14px] font-semibold text-fg-muted hover:text-fg"
            >
              <Plus className="size-4" /> Dodaj produžetak
            </button>
          )}
          {byQuarters && (
            <button
              type="button"
              onClick={() => setRows((prev) => prev.slice(0, 4).map(() => EMPTY))}
              className="inline-flex h-10 items-center text-[14px] font-semibold text-fg-muted hover:text-fg"
            >
              Očisti četvrtine
            </button>
          )}
        </div>
        <div className={`${GRID} border-t border-line`}>
          <span className="text-[13px] font-semibold text-fg-muted">Konačni</span>
          {(["home", "away"] as const).map((side) => (
            <input
              key={side}
              name={side}
              type="number"
              inputMode="numeric"
              min={0}
              max={200}
              required={!byQuarters}
              readOnly={byQuarters}
              aria-label={`Konačni rezultat, ${side === "home" ? homeName : awayName}`}
              value={total[side]}
              placeholder="0"
              onChange={(e) => number(e.target.value) && setFinal((prev) => ({ ...prev, [side]: e.target.value }))}
              onFocus={(e) => e.target.select()}
              className={INPUT}
            />
          ))}
          <span aria-hidden />
        </div>
      </div>
      <Button type="submit" disabled={pending} className="h-12 sm:w-auto sm:self-start">
        {pending ? "Čuvam…" : entered ? "Ispravi rezultat" : "Upiši rezultat"}
      </Button>
      {state.error ? (
        <p role="alert" className="text-[14px] font-medium text-crest">
          {state.error}
        </p>
      ) : (
        state.saved && (
          <p role="status" className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-mint">
            <Check className="size-4" /> Rezultat je upisan, utakmica je završena.
          </p>
        )
      )}
    </form>
  );
}
