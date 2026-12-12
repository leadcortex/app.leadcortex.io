// frontend/routes/docs.tsx
// Parent des pages d'aide : affiche la page demandée (le sommaire est dans docs.index.tsx).

import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/docs")({ component: Outlet });
