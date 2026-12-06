// frontend/components/common/mobile-pager.tsx
// Pagination des listes mobiles : 10 par page, « < 1 2 3 … > ».

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { cn } from "@/lib/core/utils";

export const MOBILE_PAGE_SIZE = 10;

export function usePagedList<T>(items: T[], pageSize = MOBILE_PAGE_SIZE) {
  const [requested, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(requested, pages);
  const pageItems = items.slice((page - 1) * pageSize, page * pageSize);
  return { pageItems, page, pages, total: items.length, pageSize, setPage };
}

type Pager = Pick<ReturnType<typeof usePagedList>, "page" | "pages" | "total" | "pageSize" | "setPage">;

export function MobilePager({ page, pages, total, pageSize, setPage }: Pager) {
  if (pages <= 1) return null;
  const shown = Array.from({ length: pages }, (_, i) => i + 1).filter(
    (p) => pages <= 5 || p === 1 || p === pages || Math.abs(p - page) <= 1,
  );
  const arrow = "grid size-10 place-items-center rounded-xl border border-border disabled:opacity-30";
  return (
    <nav aria-label="Pagination" className="flex flex-col items-center gap-2 px-3 pb-2 pt-4">
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label="Page précédente"
          disabled={page === 1}
          onClick={() => setPage(page - 1)}
          className={arrow}
        >
          <ChevronLeft className="size-4" />
        </button>
        {shown.map((p, i) => (
          <span key={p} className="flex items-center gap-1">
            {i > 0 && p - shown[i - 1]! > 1 && <span className="px-1 text-muted-foreground">…</span>}
            <button
              type="button"
              aria-current={p === page ? "page" : undefined}
              onClick={() => setPage(p)}
              className={cn(
                "grid size-10 place-items-center rounded-xl text-[13px] font-medium tabular-nums",
                p === page ? "bg-primary text-primary-foreground" : "text-muted-foreground",
              )}
            >
              {p}
            </button>
          </span>
        ))}
        <button
          type="button"
          aria-label="Page suivante"
          disabled={page === pages}
          onClick={() => setPage(page + 1)}
          className={arrow}
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
      <p className="text-[12px] text-muted-foreground tabular-nums">
        {(page - 1) * pageSize + 1}-{Math.min(page * pageSize, total)} sur {total}
      </p>
    </nav>
  );
}
