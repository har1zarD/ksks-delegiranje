"use client";

import { useState } from "react";
import { Download, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui";

/** "Preuzmi PDF": PDF se pravi na serveru par sekundi, pa dugme dok traje pokazuje da se skida. `href` null = nema šta da se preuzme */
export function PdfDownload({ href, title, className }: { href: string | null; title?: string; className?: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function download() {
    if (!href || pending) return;
    setPending(true);
    setError(undefined);
    try {
      const res = await fetch(href);
      // Istekla prijava preusmjeri na stranicu za prijavu (HTML, status 200)
      if (!res.ok || !res.headers.get("Content-Type")?.includes("application/pdf")) throw new Error(`PDF: ${res.status}`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "ksks.pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      setError("PDF nije preuzet. Pokušaj ponovo.");
    } finally {
      setPending(false);
    }
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <Button type="button" onClick={download} disabled={pending || !href} aria-busy={pending} title={title} className={className}>
        {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Download className="size-4" aria-hidden="true" />}
        <span aria-live="polite">{pending ? "Skidam PDF…" : "Preuzmi PDF"}</span>
      </Button>
      {error && <span role="alert" className="text-[13px] text-crest">{error}</span>}
    </span>
  );
}
