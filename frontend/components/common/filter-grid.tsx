// frontend/components/common/filter-grid.tsx

import type { ReactNode } from "react";

/**
 * Barre de filtres des pages Prospects et Entreprises : exactement 6 éléments,
 * rangés en 2×3, 3×2 puis une seule ligne selon la place, pour éviter l'effet escalier.
 * Les deux premiers (menus au libellé long) prennent toute la ligne quand c'est étroit.
 */
export function FilterGrid({ children }: { children: ReactNode }) {
  return (
    <div className="@container">
      <div className="grid grid-cols-2 gap-2 [&>*]:min-w-0 [&>*:nth-child(-n+2)]:col-span-2 @lg:[&>*:nth-child(-n+2)]:col-span-1 @3xl:grid-cols-3 @6xl:grid-cols-[1.4fr_1.3fr_1fr_1fr_0.8fr_auto]">
        {children}
      </div>
    </div>
  );
}
