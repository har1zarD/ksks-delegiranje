import { Check, Clock, Mail, MailCheck, MailX, Radio, X } from "lucide-react";
import type { StaffingSummary } from "@/lib/data/admin";
import { POSITION_ORDER, positionName } from "@/lib/format";
import { cx, Status } from "@/components/ui";
import { MatchLabel, type MatchSummary } from "@/components/match-line";

/** Stanje delegiranja utakmice */
export function StaffingBadge({ staffing }: { staffing: StaffingSummary }) {
  const { missing, pending } = staffing;
  if (missing.length > 0) return <Status tone="orange">Nedostaje {missing.length}</Status>;
  if (pending > 0) return <Status tone="gold">{pending} čeka</Status>;
  return <Status tone="mint">Popunjeno</Status>;
}

const sentAt = (iso: string) =>
  new Date(iso).toLocaleString("bs-BA", { timeZone: "Europe/Sarajevo", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * Da li je nominacija otišla emailom. Aktiviranje (published_at) šalje nominaciju svima;
 * delegiranja dodana poslije toga čekaju "Objavi izmjene" (`unnotified`). `compact` = na telefonu samo ikona.
 */
export function EmailStatus({ publishedAt, unnotified, compact }: { publishedAt: string | null; unnotified: number; compact?: boolean }) {
  const s = !publishedAt
    ? { icon: MailX, label: "Email nije poslan", title: "Utakmica nije aktivirana: nominacija nije poslana", tone: "border-line bg-panel-2 text-fg-muted" }
    : unnotified > 0
      ? { icon: Mail, label: "Izmjene nisu poslane", title: `Nisu obaviješteni: ${unnotified} (objavi izmjene na utakmici)`, tone: "border-amber/40 bg-amber/15 text-amber-ink" }
      : { icon: MailCheck, label: "Email poslan", title: `Nominacija poslana emailom ${sentAt(publishedAt)}`, tone: "border-mint/25 bg-mint/10 text-mint" };
  const Icon = s.icon;
  return (
    <span title={s.title} className={cx("inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border py-0.5 text-[12px] font-semibold", compact ? "px-1.5 sm:px-2" : "px-2", s.tone)}>
      <Icon className="size-3.5" aria-hidden="true" />
      <span className={compact ? "sr-only sm:not-sr-only" : undefined}>{s.label}</span>
    </span>
  );
}

export type FibaSync = { status: string; live: boolean; stats_at: string | null; team_games: { count: number }[] } | null;

/**
 * FIBA LiveStats na utakmici: povezana (čeka kraj), uživo ili statistika upisana u bazu.
 * stats_at bez box scorea = FIBA nije imala podatke (sync odustaje 2 dana nakon termina).
 */
export function FibaStatus({ fiba, compact }: { fiba: FibaSync; compact?: boolean }) {
  if (!fiba) return null;
  const s = fiba.stats_at
    ? (fiba.team_games[0]?.count ?? 0) > 0
      ? { label: "Statistika syncana", title: `Statistika s FIBA LiveStats upisana ${sentAt(fiba.stats_at)}`, tone: "border-mint/25 bg-mint/10 text-mint" }
      : { label: "FIBA bez statistike", title: "FIBA LiveStats nema podataka za ovu utakmicu", tone: "border-amber/40 bg-amber/15 text-amber-ink" }
    : fiba.live || fiba.status === "IN_PROGRESS"
      ? { label: "FIBA uživo", title: "Rezultat se svake minute prepisuje s FIBA LiveStats", tone: "border-crest/25 bg-crest/10 text-crest" }
      : { label: "FIBA povezana", title: "Statistika se upisuje kad utakmica završi na FIBA LiveStats", tone: "border-line bg-panel text-fg-muted" };
  return (
    <span title={s.title} className={cx("inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border py-0.5 text-[12px] font-semibold", compact ? "px-1.5 sm:px-2" : "px-2", s.tone)}>
      <Radio className="size-3.5" aria-hidden="true" />
      <span className={compact ? "sr-only sm:not-sr-only" : undefined}>{s.label}</span>
    </span>
  );
}

/**
 * Stanje delegiranja i emaila zakazane utakmice: jezičak u samom gornjem desnom uglu kartice.
 * Telefon: lijevo u istom redu broj utakmice i takmičenje (u redu ispod se ne ponavljaju).
 * Red (li) mora biti `relative` i imati mjesta na vrhu (pt-5 sm:pt-0).
 */
export function StaffingTab({ match, staffing, publishedAt, fiba = null }: { match: MatchSummary; staffing: StaffingSummary; publishedAt: string | null; fiba?: FibaSync }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 pl-4 sm:left-auto sm:pl-0">
      <span className="min-w-0 truncate pt-1.5 text-[12px] font-semibold text-fg-faint sm:hidden">
        <MatchLabel match={match} />
      </span>
      <div className="pointer-events-auto flex shrink-0 items-center gap-2 rounded-bl-lg border-b border-l border-line bg-panel-2 py-1 pl-2.5 pr-1.5">
        <StaffingBadge staffing={staffing} />
        <EmailStatus publishedAt={publishedAt} unnotified={staffing.unnotified} compact />
        <FibaStatus fiba={fiba} compact />
      </div>
    </div>
  );
}

/** "Haris Velić" → "Velić H." */
function shortName(name: string) {
  const w = name.trim().split(/\s+/);
  return w.length > 1 ? `${w[w.length - 1]} ${w[0][0]}.` : name;
}

/** Kvačica = potvrdio nominaciju, sat = još nije odgovorio */
function AnswerIcon({ accepted }: { accepted: boolean }) {
  return accepted ? (
    <span className="grid size-4 shrink-0 place-items-center rounded-full bg-mint text-white" title="Potvrdio">
      <Check className="size-2.5" strokeWidth={4} aria-hidden="true" />
    </span>
  ) : (
    <span className="grid size-4 shrink-0 place-items-center rounded-full bg-amber/20 text-amber-ink" title="Čeka odgovor">
      <Clock className="size-2.5" strokeWidth={3} aria-hidden="true" />
    </span>
  );
}

/** Odbio nominaciju (pozicija još nije popunjena) */
function DeclinedIcon() {
  return (
    <span className="grid size-4 shrink-0 place-items-center rounded-full bg-orange text-white" title="Odbio nominaciju">
      <X className="size-2.5" strokeWidth={4} aria-hidden="true" />
    </span>
  );
}

/** Pozicija bez ikoga */
function EmptyIcon() {
  return <span className="size-4 shrink-0 rounded-full border border-dashed border-fg-faint" title="Nedostaje" aria-hidden="true" />;
}

/**
 * Delegirani na utakmici (stanje i email su u jezičku na vrhu kartice; `sm:pt-5` = tabela ne ide pod jezičak).
 * Upražnjena pozicija ostaje u listi: ko je odbio (narandžasto, precrtano) ili "Nedostaje"; zamjena ima "umjesto …".
 * Telefon: imena u red ("Velić H.").
 * Od `sm`: mala tabela (pozicija | stanje | ime), iste širine u svakom redu liste pa su kolone poravnate.
 */
export function StaffingCrew({ staffing, digital, tabbed = true }: { staffing: StaffingSummary; digital?: boolean | null; tabbed?: boolean }) {
  const { people, missing, declined } = staffing;
  if (people.length === 0 && declined.length === 0) return null;
  const open = missing.map((position) => ({ position, declined: declined.find((d) => d.position === position) ?? null }));
  const rows = [
    ...people.map((p) => ({ kind: "person" as const, position: p.position, p })),
    ...open.map((o) => ({ kind: "open" as const, position: o.position, d: o.declined })),
  ].sort((a, b) => POSITION_ORDER.indexOf(a.position) - POSITION_ORDER.indexOf(b.position));
  return (
    // `tabbed`: od sm mjesto ispod jezička stanja (StaffingTab)
    <div className={cx("sm:w-72", tabbed && "sm:pt-5")}>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] sm:hidden">
        {rows.map((r) =>
          r.kind === "person" ? (
            <li key={r.position} className="flex items-center gap-1.5" title={`${r.p.name}, ${positionName(r.position, digital)}${r.p.replaced ? ` (umjesto ${r.p.replaced})` : ""}`}>
              <AnswerIcon accepted={r.p.accepted} />
              <span className={cx("whitespace-nowrap", r.p.accepted ? "font-medium text-fg" : "text-fg-muted")}>
                {shortName(r.p.name)}
                <span className="sr-only">{r.p.accepted ? ", potvrdio" : ", čeka odgovor"}</span>
              </span>
            </li>
          ) : (
            <li key={r.position} className="flex items-center gap-1.5" title={r.d ? `${r.d.name} odbio: ${r.d.reason ?? ""}` : `Nedostaje: ${positionName(r.position, digital)}`}>
              {r.d ? <DeclinedIcon /> : <EmptyIcon />}
              <span className={cx("whitespace-nowrap", r.d ? "text-orange line-through" : "text-fg-faint")}>
                {r.d ? shortName(r.d.name) : positionName(r.position, digital)}
                <span className="sr-only">{r.d ? ", odbio" : ", nedostaje"}</span>
              </span>
            </li>
          ),
        )}
      </ul>
      <ul className="hidden grid-cols-[6.5rem_auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5 text-[13px] sm:grid">
        {rows.map((r) => (
          <li key={r.position} className="col-span-3 grid grid-cols-subgrid items-center">
            <span className="truncate text-[12px] text-fg-faint">{positionName(r.position, digital)}</span>
            {r.kind === "person" ? (
              <>
                <AnswerIcon accepted={r.p.accepted} />
                <span className={cx("truncate", r.p.accepted ? "font-medium text-fg" : "text-fg-muted")} title={r.p.replaced ? `${r.p.name} umjesto ${r.p.replaced}` : r.p.name}>
                  {r.p.name}
                  {r.p.replaced && <span className="text-[12px] font-normal text-fg-faint"> · umjesto {shortName(r.p.replaced)}</span>}
                  <span className="sr-only">{r.p.accepted ? ", potvrdio" : ", čeka odgovor"}</span>
                </span>
              </>
            ) : r.d ? (
              <>
                <DeclinedIcon />
                <span className="truncate text-orange" title={`Odbio: ${r.d.reason ?? ""}`}>
                  <span className="line-through">{r.d.name}</span>
                  <span className="text-[12px]"> · odbio</span>
                </span>
              </>
            ) : (
              <>
                <EmptyIcon />
                <span className="truncate text-fg-faint">Nedostaje</span>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
