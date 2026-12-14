// HTML vodič za widgete (jedan samostalan fajl, otvara se s diska ili s weba): živi widgeti za sve opcije, biranje
// lige, prikaza, dizajna, teme i boje uz pregled i kod za kopiranje, galerija svih dizajna, gotovi kodovi za sve lige.
// Sve što treba je u fajlu (CSS, JS, podaci iz widgets.ts); s interneta se učitavaju samo sami widgeti (iframe).
import {
  DEFAULT_OPTIONS,
  MAX_WIDTH,
  SITE_URL,
  WIDE_DESIGNS,
  WIDGET_ACCENTS,
  WIDGET_DESIGNS,
  WIDGET_LEAGUES,
  WIDGET_THEMES,
  WIDGET_VIEWS,
  widgetHeight,
  type WidgetOptions,
} from "@/lib/widgets";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function widgetHtml(initial: WidgetOptions, liga: string = WIDGET_LEAGUES[0].slug) {
  const data = {
    site: SITE_URL,
    initial: { ...DEFAULT_OPTIONS, ...initial, liga },
    defaults: DEFAULT_OPTIONS,
    leagues: WIDGET_LEAGUES.map((l) => ({ slug: l.slug, name: l.name })),
    views: WIDGET_VIEWS,
    designs: WIDGET_DESIGNS,
    themes: WIDGET_THEMES.map((t) => ({ key: t.key, label: t.label })),
    accents: WIDGET_ACCENTS.map((a) => ({ key: a.key, label: a.label, color: a.color ?? "#18181b" })),
    heights: Object.fromEntries(WIDGET_DESIGNS.map((d) => [d.key, Object.fromEntries(WIDGET_VIEWS.map((v) => [v.key, widgetHeight({ design: d.key, view: v.key })]))])),
    maxWidth: MAX_WIDTH,
    wide: WIDE_DESIGNS,
  };
  // JSON u <script>: bez "</" (ne zatvara skriptu)
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  const site = esc(SITE_URL);

  return `<!doctype html>
<html lang="bs">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Widgeti KSKS — rezultati, raspored i tabele liga</title>
<style>
:root{--fg:#0f0f11;--muted:#5c5c66;--faint:#6b7280;--line:#e2e5e9;--panel:#fff;--bg:#f5f6f8;--soft:#f1f3f5;--brand:#18181b;color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
a{color:inherit}
.wrap{max-width:1180px;margin:0 auto;padding:32px 20px 80px}
header.top{display:flex;gap:16px;align-items:center;margin-bottom:8px}
header.top img{width:52px;height:60px;object-fit:contain}
.eyebrow{font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--faint)}
h1{font-size:30px;line-height:1.15;letter-spacing:-.03em;margin:2px 0}
h2{font-size:21px;letter-spacing:-.02em;margin:44px 0 12px}
h3{font-size:16px;margin:0}
p{margin:6px 0}
.muted{color:var(--muted)}
.small{font-size:13px}
.bar{height:3px;background:var(--brand);border-radius:2px;margin:18px 0 8px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:20px}
ul.points{padding-left:18px;margin:8px 0}
ul.points li{margin:6px 0}
.steps{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(240px,1fr))}
.step b{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:50%;background:var(--brand);color:#fff;font-size:13px;margin-right:8px}
.picker{display:grid;gap:14px}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.row > .label{width:92px;font-size:13px;font-weight:600;color:var(--muted)}
.seg{display:inline-flex;flex-wrap:wrap;gap:3px;background:#ececef;border-radius:9px;padding:3px}
.seg button{border:0;background:transparent;border-radius:7px;padding:7px 12px;font:600 14px/1 inherit;color:var(--muted);cursor:pointer}
.seg button[aria-pressed=true]{background:#fff;color:var(--fg);box-shadow:0 1px 2px rgba(16,16,20,.12)}
.dot{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:6px;vertical-align:-1px;border:1px solid rgba(0,0,0,.15)}
.hint{font-size:13px;color:var(--muted)}
.live{display:grid;gap:24px;grid-template-columns:minmax(0,auto) minmax(0,1fr);align-items:start}
.live.strip{grid-template-columns:minmax(0,1fr)}
.frame{background:repeating-conic-gradient(#eceef1 0 25%,#f6f7f9 0 50%) 0 0/16px 16px;border:1px solid var(--line);border-radius:12px;padding:12px;overflow:auto}
.frame iframe{display:block;border:0;width:100%;background:#fff;border-radius:6px}
pre.code{margin:8px 0 0;background:var(--soft);border:1px solid var(--line);border-radius:8px;padding:12px;white-space:pre-wrap;word-break:break-all;font:12.5px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.copy{border:1px solid var(--line);background:#fff;border-radius:8px;padding:7px 12px;font:600 13px inherit;cursor:pointer}
.copy.ok{border-color:#16803c;color:#16803c}
.gallery{display:grid;gap:20px;grid-template-columns:repeat(auto-fill,minmax(330px,1fr))}
.gallery .item{display:flex;flex-direction:column;gap:8px;min-width:0}
.gallery .item.wide{grid-column:1/-1}
.gallery .head{display:flex;justify-content:space-between;align-items:center;gap:8px}
table.opts{width:100%;border-collapse:collapse;font-size:14px}
table.opts td,table.opts th{border-bottom:1px solid var(--line);padding:8px 6px;text-align:left;vertical-align:top}
table.opts th{font-size:12px;color:var(--faint);font-weight:600}
code{font:13px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--soft);padding:1px 5px;border-radius:4px}
.codes{display:grid;gap:16px}
.codes .league{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px}
.codes .line{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:10px;font-size:12px;font-weight:700;letter-spacing:.06em;color:var(--faint);text-transform:uppercase}
footer{margin-top:48px;font-size:13px;color:var(--faint)}
@media (max-width:860px){.live{grid-template-columns:minmax(0,1fr)}}
</style>
</head>
<body>
<div class="wrap">
  <header class="top">
    <img src="${site}/brand/ksks-logo-512.png" alt="KSKS">
    <div>
      <div class="eyebrow">Košarkaški savez Kantona Sarajevo</div>
      <h1>Widgeti: rezultati, raspored i tabele liga</h1>
      <div class="muted">Vodič za ugradnju na portal ili web stranicu. Svi widgeti ispod su živi: ovako izgledaju i kod vas.</div>
    </div>
  </header>
  <div class="bar" id="bar"></div>

  <h2>Šta dobijate</h2>
  <div class="card">
    <ul class="points">
      <li>Rezultate, raspored i tabelu ${WIDGET_LEAGUES.length} liga: ${esc(WIDGET_LEAGUES.map((l) => l.name).join(", "))}.</li>
      <li>Sve utakmice lige (ne samo one u Sarajevu), sa grbovima klubova. Klik na utakmicu otvara punu statistiku (box score) na FIBA LiveStats.</li>
      <li>Rezultati uživo: dok se utakmica igra, widget pokazuje trenutni rezultat i oznaku UŽIVO; otvoren widget se sam osvježava (svaku minutu dok se igra, inače svakih 5 minuta).</li>
      <li>Raspored narednih utakmica: dan, sat početka, kolo i dvorana čim su poznati. Dok sat nije objavljen, prikazuje se termin kola iz službenog rasporeda s oznakom „sat naknadno“.</li>
      <li>Tabela po pravilima FIBA (pobjeda 2 boda, poraz 1, kod istog broja bodova međusobne utakmice) se računa sama poslije svake utakmice.</li>
      <li>Unutar widgeta posjetilac bira Rezultati, Raspored ili Tabela. Bez registracije, bez reklama i bez kolačića.</li>
    </ul>
  </div>

  <h2>Ugradnja u 3 koraka</h2>
  <div class="steps">
    <div class="card step"><p><b>1</b><strong>Izaberite izgled</strong></p><p class="muted small">Ispod birate ligu, prikaz, dizajn, temu i boju, i odmah vidite kako izgleda.</p></div>
    <div class="card step"><p><b>2</b><strong>Kopirajte kod</strong></p><p class="muted small">Dugme „Kopiraj“ uz kod. Kod je jedan red (iframe) i ostaje isti cijelu sezonu.</p></div>
    <div class="card step"><p><b>3</b><strong>Zalijepite u stranicu</strong></p><p class="muted small">WordPress: blok „Custom HTML“ (Prilagođeni HTML) u članku, ili Izgled → Widgeti → „Custom HTML“ za bočnu traku. Drugi sistemi: bilo koje mjesto koje prima HTML.</p></div>
  </div>

  <h2>Izaberite i pogledajte</h2>
  <div class="card picker" id="picker"></div>
  <div class="live" id="live" style="margin-top:16px">
    <div class="frame" id="frame"></div>
    <div>
      <div class="row" style="justify-content:space-between"><h3>Kod za ugradnju</h3><button class="copy" data-copy="code">Kopiraj kod</button></div>
      <pre class="code" id="code"></pre>
      <p class="hint">width="100%" znači da widget zauzme širinu mjesta u koje ga stavite (do max-width). height je visina u pikselima; ako je sadržaj duži, widget se skrola iznutra. Oboje možete promijeniti.</p>
      <div class="row" style="justify-content:space-between;margin-top:14px"><h3>Direktan link</h3><button class="copy" data-copy="link">Kopiraj link</button></div>
      <pre class="code" id="link"></pre>
    </div>
  </div>

  <h2>Svi dizajni</h2>
  <p class="muted">Ista liga, prikaz, tema i boja kao gore, u svih ${WIDGET_DESIGNS.length} dizajna. „Izaberi“ prebacuje izbor gore.</p>
  <div class="gallery" id="gallery"></div>

  <h2>Sve opcije</h2>
  <div class="card">
    <p class="muted">Adresa widgeta je <code>${site}/widget/&lt;liga&gt;</code>, a opcije se dodaju iza <code>?</code> i spajaju sa <code>&amp;</code>. Podrazumijevane vrijednosti se ne pišu.</p>
    <table class="opts" id="opts"></table>
  </div>

  <h2>Gotovi kodovi za sve lige</h2>
  <p class="muted" id="codesNote"></p>
  <div class="codes" id="codes"></div>

  <h2>Podaci i tačnost</h2>
  <div class="card">
    <ul class="points">
      <li>Rezultati dolaze s FIBA LiveStats (zapisnik koji se vodi na utakmici), za sve utakmice lige. Ekipe su vezane za službeni spisak ekipa takmičenja, pa se nazivi i grbovi uvijek prikazuju isto.</li>
      <li>Rezultat koji je savez upisao ili registrovao (npr. službeni rezultat 20:0) ima prednost nad zapisnikom. Utakmice koje nisu vođene na FIBA LiveStats upisujemo ručno, uz provjeren izvor.</li>
      <li>Raspored: tačan termin i dvorana iz sistema delegiranja KSKS i sa FIBA LiveStats (utakmice se tamo zakazuju nekoliko dana unaprijed); za A2 ligu jug i A1 ligu žene i termini kola iz službenog rasporeda saveza.</li>
      <li>Tabela: pobjeda 2 boda, poraz 1. Kod istog broja bodova odlučuju međusobne utakmice tih ekipa (FIBA pravila, Dodatak D), pa tek onda koš razlika.</li>
      <li>Osvježavanje: podaci na serveru se obnavljaju svakih 30 sekundi; otvoren widget se sam osvježi svaku minutu dok se igra, inače svakih 5 minuta. Widget ne postavlja kolačiće.</li>
    </ul>
  </div>
  <footer>Pitanja i prijava greške: Košarkaški savez Kantona Sarajevo · ${site.replace(/^https?:\/\//, "")}</footer>
</div>

<script>
const D = ${json};
const S = { ...D.initial };
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const label = (list, key) => list.find((x) => x.key === key).label;

function path(slug, o) {
  const q = new URLSearchParams();
  if (o.view !== D.defaults.view) q.set("prikaz", o.view);
  if (o.design !== D.defaults.design) q.set("dizajn", o.design);
  if (o.theme !== D.defaults.theme) q.set("tema", o.theme);
  if (o.accent !== D.defaults.accent) q.set("boja", o.accent);
  const s = q.toString();
  return "/widget/" + slug + (s ? "?" + s : "");
}
const url = (slug, o) => D.site + path(slug, o);
const height = (o) => D.heights[o.design][o.view];
function embed(slug, o) {
  const l = D.leagues.find((x) => x.slug === slug);
  return '<iframe src="' + url(slug, o) + '" title="' + l.name + " — " + label(D.views, o.view).toLowerCase() + '" width="100%" height="' + height(o) + '" style="border:0;max-width:' + D.maxWidth[o.design] + 'px" loading="lazy"></iframe>';
}
function frame(slug, o, extra) {
  return '<iframe src="' + esc(url(slug, o)) + '" height="' + height(o) + '" style="max-width:' + D.maxWidth[o.design] + 'px" title="Widget" ' + (extra || "") + "></iframe>";
}

function seg(name, items, current, render) {
  return '<div class="row"><span class="label">' + name + '</span><div class="seg">' +
    items.map((it) => '<button type="button" data-set="' + render.key + '" data-value="' + it.key + '" aria-pressed="' + (it.key === current) + '">' + render.text(it) + "</button>").join("") +
    "</div></div>";
}

function draw() {
  const o = { view: S.view, design: S.design, theme: S.theme, accent: S.accent };
  const design = D.designs.find((d) => d.key === S.design);
  $("bar").style.background = D.accents.find((a) => a.key === S.accent).color;
  $("picker").innerHTML =
    seg("Liga", D.leagues.map((l) => ({ key: l.slug, label: l.name })), S.liga, { key: "liga", text: (x) => esc(x.label) }) +
    seg("Prikaz", D.views, S.view, { key: "view", text: (x) => x.label }) +
    seg("Dizajn", D.designs, S.design, { key: "design", text: (x) => x.label }) +
    seg("Tema", D.themes, S.theme, { key: "theme", text: (x) => x.label }) +
    seg("Boja", D.accents, S.accent, { key: "accent", text: (x) => '<span class="dot" style="background:' + x.color + '"></span>' + x.label }) +
    '<p class="hint"><strong>' + design.label + ":</strong> " + esc(design.hint + " " + design.use) + "</p>";
  $("live").classList.toggle("strip", D.wide.includes(S.design));
  // Okvir pregleda je širok kao widget na portalu (najveća širina dizajna), ne kao kolona
  $("frame").style.width = "min(100%, " + (D.maxWidth[S.design] + 26) + "px)";
  $("frame").innerHTML = frame(S.liga, o);
  $("code").textContent = embed(S.liga, o);
  $("link").textContent = url(S.liga, o);
  $("gallery").innerHTML = D.designs.map((d) => {
    const g = { ...o, design: d.key };
    return '<div class="item' + (D.wide.includes(d.key) ? " wide" : "") + '"><div class="head"><h3>' + d.label +
      '</h3><button class="copy" type="button" data-set="design" data-value="' + d.key + '">' + (d.key === S.design ? "Izabran" : "Izaberi") +
      '</button></div><div class="hint">' + esc(d.hint) + '</div><div class="frame">' + frame(S.liga, g, 'loading="lazy"') + "</div></div>";
  }).join("");
  $("codesNote").textContent = "Izgled: " + design.label + ", tema " + label(D.themes, S.theme).toLowerCase() + ", boja " + label(D.accents, S.accent).toLowerCase() +
    ". Za svaku ligu po jedan kod za svaki prikaz koji se prvi otvara; dovoljan je jedan po ligi (u widgetu se prebacuje).";
  $("codes").innerHTML = D.leagues.map((l) =>
    '<div class="league"><h3>' + esc(l.name) + "</h3>" +
    D.views.map((v) => {
      const c = embed(l.slug, { ...o, view: v.key });
      return '<div class="line"><span>' + v.label + " · visina " + height({ ...o, view: v.key }) + ' px</span><button class="copy" type="button" data-text="' + esc(c) + '">Kopiraj</button></div><pre class="code">' + esc(c) + "</pre>";
    }).join("") + "</div>").join("");
}

function options() {
  const rows = [
    ["Liga", "/widget/…", D.leagues.map((l) => "<code>" + l.slug + "</code> " + esc(l.name)).join("<br>")],
    ["Prikaz", "prikaz=", D.views.map((v) => "<code>" + v.key + "</code> " + v.label + (v.key === D.defaults.view ? " (podrazumijevano)" : "")).join("<br>")],
    ["Dizajn", "dizajn=", D.designs.map((d) => "<code>" + d.key + "</code> <strong>" + d.label + "</strong>" + (d.key === D.defaults.design ? " (podrazumijevano)" : "") + " — " + esc(d.hint + " " + d.use)).join("<br>")],
    ["Tema", "tema=", D.themes.map((t) => "<code>" + t.key + "</code> " + t.label + (t.key === D.defaults.theme ? " (podrazumijevano)" : "")).join("<br>")],
    ["Boja", "boja=", D.accents.map((a) => '<span class="dot" style="background:' + a.color + '"></span><code>' + a.key + "</code> " + a.label + (a.key === D.defaults.accent ? " (podrazumijevano)" : "")).join("<br>")],
  ];
  $("opts").innerHTML = "<tr><th>Opcija</th><th>U adresi</th><th>Vrijednosti</th></tr>" + rows.map((r) => "<tr><td><strong>" + r[0] + "</strong></td><td><code>" + r[1] + "</code></td><td>" + r[2] + "</td></tr>").join("") +
    '<tr><td><strong>Primjer</strong></td><td colspan="2"><code>' + esc(url("premijer-liga", { view: "tabela", design: "kartice", theme: "tamna", accent: "narandzasta" })) + "</code></td></tr>";
}

async function copy(text, button) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = document.createElement("textarea");
    t.value = text; document.body.append(t); t.select(); document.execCommand("copy"); t.remove();
  }
  const old = button.textContent;
  button.textContent = "Kopirano"; button.classList.add("ok");
  setTimeout(() => { button.textContent = old; button.classList.remove("ok"); }, 1500);
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.set) {
    S[b.dataset.set] = b.dataset.value;
    draw();
    if (b.closest("#gallery")) $("picker").scrollIntoView({ behavior: "smooth" });
  } else if (b.dataset.copy) copy($(b.dataset.copy).textContent, b);
  else if (b.dataset.text) copy(b.dataset.text, b);
});

options();
draw();
</script>
</body>
</html>
`;
}
