"use client";

import { useState } from "react";
import { Download, FileText, Search, X } from "lucide-react";
import { buttonClass, CARD, cx, inputClass } from "@/components/ui";
import { WEEKDAYS } from "@/lib/format";
import type { DayAvailability, TournamentOfficial } from "@/lib/data/tournaments";

/** Stanje osobe za jedan dan; "dostupan" = cijeli dan ili satnica */
type DayStatus = "dan" | "sati" | "ne" | "nema";
type Filter = DayStatus | "dostupan";
type Role = "svi" | "sudije" | "pomocne";

const FILTERS: { value: Filter; label: string; tone: string }[] = [
  { value: "dostupan", label: "Dostupno", tone: "text-mint" },
  { value: "dan", label: "Cijeli dan", tone: "text-fg" },
  { value: "sati", label: "Satnica", tone: "text-fg" },
  { value: "ne", label: "Nije", tone: "text-crest" },
  { value: "nema", label: "Bez unosa", tone: "text-fg-faint" },
];
const FILTER_LABEL = Object.fromEntries(FILTERS.map((f) => [f.value, f.label.toLowerCase()])) as Record<Filter, string>;

function statusOf(a?: DayAvailability): DayStatus {
  if (!a) return "nema";
  if (!a.available) return "ne";
  return a.from || a.to ? "sati" : "dan";
}
const matches = (f: Filter, a?: DayAvailability) => (f === "dostupan" ? a?.available === true : statusOf(a) === f);

/** "ned" + "27. 12." iz "2026-12-27" */
function dayShort(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return { weekday: WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()], date: `${d}. ${m}.` };
}

/** Pretraga bez dijakritika i velikih slova ("dzenan" nalazi "Dženan") */
const plain = (s: string) => s.toLocaleLowerCase("bs").replace(/đ/g, "dj").normalize("NFD").replace(/[̀-ͯ]/g, "");

/**
 * Ko je dostupan na turniru: redovi su ljudi, kolone dani. Klik na brojku ispod datuma filtrira ljude po stanju
 * tog dana (dostupno, cijeli dan, satnica, nije, bez unosa); uz to filter po ulozi i pretraga po imenu.
 * PDF (pregled i preuzimanje) prati izabranu ulogu.
 */
export function AvailabilityTable({
  tournamentId,
  days,
  officials,
  availability,
}: {
  tournamentId: string;
  days: string[];
  officials: TournamentOfficial[];
  availability: DayAvailability[];
}) {
  const [filter, setFilter] = useState<{ day: string; status: Filter } | null>(null);
  const [role, setRole] = useState<Role>("svi");
  const [q, setQ] = useState("");

  const byPerson = new Map<string, Map<string, DayAvailability>>();
  for (const a of availability) {
    const m = byPerson.get(a.profile_id) ?? new Map<string, DayAvailability>();
    m.set(a.day, a);
    byPerson.set(a.profile_id, m);
  }
  const get = (profileId: string, day: string) => byPerson.get(profileId)?.get(day);

  const isReferee = (p: TournamentOfficial) => p.is_referee;
  const isTableOnly = (p: TournamentOfficial) => p.is_table && !p.is_referee;
  const inRole = officials.filter((p) => role === "svi" || (role === "sudije" ? isReferee(p) : isTableOnly(p)));
  const query = plain(q.trim());
  const shown = inRole
    .filter((p) => !query || plain(p.full_name).includes(query))
    .filter((p) => !filter || matches(filter.status, get(p.id, filter.day)))
    // Filter po dostupnosti: prvo cijeli dan, pa po satu početka
    .sort((a, b) => (filter ? (get(a.id, filter.day)?.from ?? "").localeCompare(get(b.id, filter.day)?.from ?? "") : 0));

  const groups = [
    { title: "Sudije", people: shown.filter(isReferee) },
    { title: "Pomoćne sudije", people: shown.filter(isTableOnly) },
  ].filter((g) => g.people.length > 0);

  const toggle = (day: string, status: Filter) => setFilter((f) => (f?.day === day && f.status === status ? null : { day, status }));
  const active = filter && dayShort(filter.day);
  const pdf = `/admin/turnir/${tournamentId}/pdf${role === "svi" ? "" : `?uloga=${role}`}`;
  const download = `${pdf}${role === "svi" ? "?" : "&"}preuzmi`;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex gap-0.5 rounded-lg bg-track p-[3px]">
          {(
            [
              { value: "svi", label: "Svi", n: officials.length },
              { value: "sudije", label: "Sudije", n: officials.filter(isReferee).length },
              { value: "pomocne", label: "Pomoćne sudije", n: officials.filter(isTableOnly).length },
            ] as const
          ).map((r) => (
            <button
              key={r.value}
              type="button"
              aria-pressed={role === r.value}
              onClick={() => setRole(r.value)}
              className={cx(
                "whitespace-nowrap rounded-md px-3 py-2 text-[14px] font-semibold transition-colors sm:py-1.5",
                role === r.value ? "bg-panel-3 text-fg shadow-segment" : "text-fg-muted hover:bg-panel-3/60 hover:text-fg",
              )}
            >
              {r.label} <span className="tabular font-medium text-fg-muted">{r.n}</span>
            </button>
          ))}
        </div>
        <label className="relative block w-full sm:w-64">
          <span className="sr-only">Traži po imenu</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Traži po imenu" className={cx(inputClass, "pl-10")} />
        </label>
        {filter && active && (
          <span className="inline-flex items-center gap-2 rounded-lg border border-brand bg-brand-soft py-1 pl-3 pr-1 text-[14px] font-medium text-brand">
            <span className="uppercase">{active.weekday}</span> {active.date}: {FILTER_LABEL[filter.status]} · {shown.length}
            <button type="button" onClick={() => setFilter(null)} aria-label="Poništi filter" className="grid size-7 place-items-center rounded-md hover:bg-brand/10">
              <X className="size-4" />
            </button>
          </span>
        )}
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <a href={pdf} target="_blank" rel="noopener" className={buttonClass("secondary")}>
            <FileText className="size-4" aria-hidden="true" /> PDF pregled
          </a>
          <a href={download} download className={buttonClass()}>
            <Download className="size-4" aria-hidden="true" /> Preuzmi PDF
          </a>
        </div>
      </div>

      <div className={cx(CARD, "overflow-x-auto")}>
        <table className="w-full border-collapse text-left text-[14px]">
          <thead>
            <tr className="border-b border-line bg-panel-2">
              <th scope="col" className="sticky left-0 z-10 min-w-44 bg-panel-2 px-4 py-2.5 align-bottom text-[13px] font-medium text-fg-muted sm:px-6">
                Ime
              </th>
              {days.map((d) => {
                const { weekday, date } = dayShort(d);
                const on = filter?.day === d;
                return (
                  <th key={d} scope="col" className={cx("min-w-36 px-2 py-2.5 align-top font-normal", on && "bg-brand-soft")}>
                    <span className="block text-center text-[12px] font-medium uppercase text-fg-muted">{weekday}</span>
                    <span className="mb-2 block text-center text-[15px] font-semibold">{date}</span>
                    <span className="flex flex-col gap-0.5">
                      {FILTERS.map((f) => {
                        const n = inRole.filter((p) => matches(f.value, get(p.id, d))).length;
                        const selected = on && filter?.status === f.value;
                        return (
                          <button
                            key={f.value}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => toggle(d, f.value)}
                            className={cx(
                              "flex items-center justify-between gap-3 rounded-md px-2 py-1 text-[12px] font-medium transition-colors",
                              selected ? "bg-brand text-brand-ink" : cx(f.tone, "hover:bg-panel-3"),
                              f.value === "dostupan" && !selected && "font-semibold",
                            )}
                          >
                            <span>{f.label}</span>
                            <span className="tabular">{n}</span>
                          </button>
                        );
                      })}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          {groups.length === 0 && (
            <tbody>
              <tr>
                <td colSpan={days.length + 1} className="px-4 py-8 text-center text-[14px] text-fg-muted sm:px-6">
                  Niko ne odgovara filteru.
                </td>
              </tr>
            </tbody>
          )}
          {groups.map((g) => (
            <tbody key={g.title}>
              <tr className="border-b border-line">
                <th scope="colgroup" colSpan={days.length + 1} className="sticky left-0 bg-panel px-4 pb-1.5 pt-4 text-[12px] font-bold uppercase tracking-[0.06em] text-fg-faint sm:px-6">
                  {g.title} ({g.people.length})
                </th>
              </tr>
              {g.people.map((p) => (
                <tr key={p.id} className="border-b border-line last:border-b-0">
                  <th scope="row" className="sticky left-0 z-10 bg-panel px-4 py-2.5 font-medium sm:px-6">
                    <span className="block max-w-56 truncate">{p.full_name}</span>
                    {p.is_referee && p.is_table && <span className="block text-[12px] font-normal text-fg-muted">i pomoćni sudija</span>}
                  </th>
                  {days.map((d) => (
                    <td key={d} className={cx("px-2 py-1.5 text-center", filter?.day === d && "bg-brand-soft/60")}>
                      <Cell a={get(p.id, d)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}

/** Jedan dan jedne osobe: bez unosa, nije dostupan, cijeli dan ili od kad do kad */
function Cell({ a }: { a?: DayAvailability }) {
  if (!a) return <span className="text-fg-faint">—</span>;
  if (!a.available) return <span className="inline-block rounded-md bg-crest/[0.08] px-2 py-1 text-[13px] font-semibold text-crest">Nije</span>;
  const label = a.from && a.to ? `${a.from}–${a.to}` : a.from ? `od ${a.from}` : a.to ? `do ${a.to}` : "Cijeli dan";
  return <span className="tabular inline-block whitespace-nowrap rounded-md bg-mint/[0.12] px-2 py-1 text-[13px] font-semibold text-mint">{label}</span>;
}
