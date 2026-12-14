"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cx } from "@/components/ui";

/** Vodoravni red kartica sa strelicama lijevo i desno (kao semafor na portalu); listanje i prstom/točkićem */
export function Scroller({ children, className, arrowClass }: { children: ReactNode; className?: string; arrowClass?: string }) {
  const ref = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setEdge({ start: el.scrollLeft <= 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 });
    update();
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  const by = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.85, behavior: "smooth" });
  const arrow = (dir: 1 | -1, off: boolean) => (
    <button
      type="button"
      onClick={() => by(dir)}
      disabled={off}
      aria-label={dir < 0 ? "Prethodne" : "Sljedeće"}
      className={cx("grid w-7 shrink-0 place-items-center transition-opacity disabled:opacity-25", arrowClass)}
    >
      {dir < 0 ? <ChevronLeft className="size-5" /> : <ChevronRight className="size-5" />}
    </button>
  );

  return (
    <div className="flex items-stretch gap-1.5">
      {arrow(-1, edge.start)}
      <ul ref={ref} className={cx("flex min-w-0 flex-1 snap-x gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}>
        {children}
      </ul>
      {arrow(1, edge.end)}
    </div>
  );
}
