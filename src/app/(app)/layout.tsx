import { Suspense } from "react";
import { getCurrentUser, type Role } from "@/lib/auth";
import { hasOpenTournament } from "@/lib/data/tournaments";
import { logout } from "@/app/prijava/actions";
import { AutoRefresh } from "@/components/auto-refresh";
import { InstallApp } from "@/components/install-app";
import { cx, GUTTER } from "@/components/ui";
import { AppNav, AppNavSkeleton, type NavItem } from "./nav";

const PERSONAL: NavItem[] = [
  { href: "/nominacije", label: "Nominacije", icon: "nominations", primary: true },
  { href: "/utakmice", label: "Utakmice", icon: "matches", primary: true },
  { href: "/rezultati", label: "Rezultati", icon: "results" },
  { href: "/fiba", label: "FIBA uživo", icon: "live", primary: true },
  { href: "/odsustva", label: "Odsustva", icon: "absences", primary: true },
  { href: "/moje-naknade", label: "Naknade", icon: "fees", primary: true },
];

const NAV: Record<Role, NavItem[]> = {
  admin: [
    { href: "/admin", label: "Pregled", icon: "overview", primary: true },
    { href: "/admin/utakmice", label: "Utakmice", icon: "matches", primary: true },
    { href: "/rezultati", label: "Rezultati", icon: "results", primary: true },
    { href: "/fiba", label: "FIBA uživo", icon: "live" },
    { href: "/admin/naknade", label: "Naknade", icon: "fees" },
    { href: "/admin/objave", label: "Slike za objavu", icon: "social" },
    { href: "/admin/bilteni", label: "Bilteni", icon: "bulletins" },
    { href: "/admin/statistika", label: "Statistika", icon: "stats" },
    { href: "/admin/kotizacije", label: "Kotizacije", icon: "registrations" },
    // Rjeđe korišteno: na dnu
    { href: "/admin/takmicenja", label: "Takmičenja", icon: "competitions" },
    { href: "/admin/ljudi", label: "Službena lica", icon: "people", primary: true },
  ],
  official: PERSONAL,
  commissioner: PERSONAL,
};

const ROLE_LABEL: Record<Role, string> = {
  admin: "Savez",
  official: "Službeno lice",
  commissioner: "Komesar",
};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={<AppNavSkeleton />}>
        <UserNav />
      </Suspense>
      {/* overflow-x-clip: ništa šire od ekrana ne pravi vodoravni skrol (clip, ne hidden, da sticky radi) */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip lg:pl-64 print:pl-0">
        <main className={cx("mx-auto w-full max-w-6xl flex-1 pb-[calc(env(safe-area-inset-bottom)+96px)] pt-6 sm:pt-10 lg:pb-20", GUTTER)}>
          <InstallApp dismissible floating />
          {/* Stranica ostavljena otvorena (telefon, tab) se osvježi pri povratku, da niko ne gleda staro stanje */}
          <AutoRefresh />
          {children}
        </main>
      </div>
    </>
  );
}

/** Sudije i pomoćne sudije vide tab samo dok admin drži otvoren unos dostupnosti za turnir */
const AVAILABILITY: NavItem = { href: "/turnir-dostupnost", label: "Turnir dostupnost", short: "Turnir", icon: "availability", primary: true };

async function UserNav() {
  const user = await getCurrentUser();
  const availability = (user.isReferee || user.isTable) && (await hasOpenTournament());
  // Admin koji je i sudija / pomoćni sudija / komesar vidi i svoje nominacije (pod "Više" na mobitelu); Licence pa Turnir na dnu
  const items: NavItem[] =
    user.role === "admin"
      ? [
          ...NAV.admin,
          ...(user.isReferee || user.isTable || user.isCommissioner ? [{ href: "/nominacije", label: "Moje nominacije", icon: "nominations" as const }] : []),
          ...(availability ? [{ ...AVAILABILITY, primary: false }] : []),
          { href: "/admin/licence", label: "Licence", icon: "licenses" },
          { href: "/admin/turnir", label: "Turnir", icon: "tournament" },
          { href: "/admin/widgeti", label: "Widgeti", icon: "widgets" },
        ]
      : // Turnir dostupnost ide odmah iza Odsustava (Naknade tada prelaze pod "Više");
        // komesar (uloga ili oznaka na profilu) na kraju vidi licence Omladinske lige KS, samo pregled
        [
          ...NAV[user.role].flatMap((i) => (availability && i.href === "/odsustva" ? [i, AVAILABILITY] : [i])),
          ...(user.role === "commissioner" || user.isCommissioner ? [{ href: "/licence", label: "Licence", icon: "licenses" as const }] : []),
        ];
  return <AppNav items={items} user={user.fullName} roleLabel={ROLE_LABEL[user.role]} logout={logout} />;
}
