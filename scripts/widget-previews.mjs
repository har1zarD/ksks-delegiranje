// Slike izgleda widgeta za PDF uputstvo (public/widget-previews/<dizajn>-<prikaz>[-<tema>].jpg), s produkcije.
// Headless Chrome preko DevTools protokola: tačna veličina ekrana kao iframe na portalu (Emulation, bez minimalne
// širine prozora), oštrina 2×, slika tek kad se učitaju i grbovi. Bez dodatnih paketa (Node 24: WebSocket, fetch).
// Pokretanje (macOS, Chrome instaliran): node scripts/widget-previews.mjs [https://app.ksksarajevo.ba]
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import sharp from "sharp";

const BASE = process.argv[2] ?? "https://app.ksksarajevo.ba";
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(import.meta.dirname, "..", "public", "widget-previews");
const LEAGUE = "a2-jug"; // ima rezultate, raspored s kolom i dvoranom i tabelu
const SCALE = 2;

/** Veličina iframe-a po dizajnu (tipična širina na portalu), u CSS pikselima */
const SIZE = {
  lista: [400, 640],
  kartice: [640, 660],
  semafor: [400, 640],
  traka: [960, 176],
  minimal: [360, 520],
  "semafor-traka": [1200, 270],
  "semafor-mreza": [760, 620],
};
const VIEWS = ["rezultati", "raspored", "tabela"];
const shots = [
  ...Object.keys(SIZE).flatMap((design) => VIEWS.map((view) => ({ design, view, theme: "svijetla" }))),
  { design: "lista", view: "rezultati", theme: "tamna" },
  { design: "kartice", view: "tabela", theme: "tamna" },
];

const query = ({ design, view, theme }) =>
  new URLSearchParams({ ...(view !== "rezultati" && { prikaz: view }), ...(design !== "lista" && { dizajn: design }), ...(theme !== "svijetla" && { tema: theme }) });

await mkdir(OUT, { recursive: true });
const profile = await mkdtemp(path.join(os.tmpdir(), "widget-previews-"));
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });
try {
  // Port DevTools-a Chrome upiše u DevToolsActivePort
  let port;
  for (let i = 0; i < 100 && !port; i++) {
    port = await readFile(path.join(profile, "DevToolsActivePort"), "utf8").then((s) => s.split("\n")[0]).catch(() => null);
    if (!port) await sleep(100);
  }
  const [target] = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter((t) => t.type === "page");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let id = 0;
  const pending = new Map();
  const listeners = new Set();
  ws.addEventListener("message", (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    } else for (const l of listeners) l(msg);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const n = ++id;
      pending.set(n, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  const once = (method) => new Promise((r) => { const l = (m) => m.method === method && (listeners.delete(l), r(m.params)); listeners.add(l); });

  await send("Page.enable");
  for (const shot of shots) {
    const [w, h] = SIZE[shot.design];
    const q = query(shot).toString();
    const url = `${BASE}/widget/${LEAGUE}${q ? `?${q}` : ""}`;
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: SCALE, mobile: false });
    const loaded = once("Page.loadEventFired");
    await send("Page.navigate", { url });
    await loaded;
    // Grbovi (lazy) i fontovi: sačekaj da su sve slike u vidnom polju učitane
    await send("Runtime.evaluate", {
      expression: `Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 5000); }))])`,
      awaitPromise: true,
    });
    await sleep(400);
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    const name = `${shot.design}-${shot.view}${shot.theme === "svijetla" ? "" : `-${shot.theme}`}.jpg`;
    await sharp(Buffer.from(data, "base64")).jpeg({ quality: 80, mozjpeg: true }).toFile(path.join(OUT, name));
    console.log("ok", name, url);
  }
  ws.close();
} finally {
  chrome.kill();
  await sleep(300);
  await rm(profile, { recursive: true, force: true });
}
