import os from "node:os";
import sharp from "sharp";
import { createWorker } from "tesseract.js";
import { sarajevoToISO } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";

const SHARE = "https://webcast.dcd.shared.geniussports.com/share/twitter.php";

/** Isječak share slike (439×230), uvećan i crno-bijeli, da ga OCR pouzdano pročita */
function crop(png: Buffer, left: number, top: number, width: number, height: number) {
  return sharp(png).extract({ left, top, width, height }).resize({ width: width * 3 }).grayscale().threshold(150).png().toBuffer();
}

/** Šifra ekipe (npr. "BSN", "KOŠ") iz OCR teksta */
function code(text: string) {
  return text.toUpperCase().match(/[A-ZČĆŽŠĐ0-9]{2,4}/)?.[0] ?? "";
}

/**
 * FIBA utakmice na čekanju (kreirane, nepokrenute) nemaju ekipe na LiveStats, ali Genius share slika ima šifre ekipa
 * (domaćin lijevo) i datum/vrijeme. Pokreće je pg_cron (ocr-fiba-pending) s tokenom iz fiba_scan_state; rezultat
 * upisuje fiba_ocr_save, a link_fiba_pending veže utakmicu s našom prije početka.
 */
export async function GET(request: Request) {
  const token = request.headers.get("x-fiba-token") ?? "";
  const db = createAdminClient();
  const { data: queue, error } = await db.rpc("fiba_ocr_queue", { token });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  if (!queue?.length) return Response.json({ read: 0 });

  const worker = await createWorker("eng", 1, { cachePath: os.tmpdir() });
  let read = 0;
  try {
    for (const { id } of queue) {
      const res = await fetch(`${SHARE}?matchId=${id}&sport=basketball`, { cache: "no-store" });
      if (!res.ok) continue;
      const png = Buffer.from(await res.arrayBuffer());
      // Domaćin lijevo, gost desno (svaka polovina posebno, da nepročitana šifra ne zamijeni strane)
      const home = code((await worker.recognize(await crop(png, 0, 140, 219, 40))).data.text);
      const away = code((await worker.recognize(await crop(png, 220, 140, 219, 40))).data.text);
      const when = (await worker.recognize(await crop(png, 0, 196, 439, 26))).data.text;
      const date = when.match(/(\d{2})\/(\d{2})\/(\d{2})\D+(\d{1,2}):(\d{2})/);
      const startsAt = date ? sarajevoToISO(`20${date[3]}-${date[2]}-${date[1]}`, `${date[4].padStart(2, "0")}:${date[5]}`) : null;
      await db.rpc("fiba_ocr_save", { token, game: id, starts: startsAt, home, away });
      read++;
    }
  } finally {
    await worker.terminate();
  }
  await db.rpc("link_fiba_pending");
  return Response.json({ read });
}
