// frontend/routes/app/agent.tsx

import { createFileRoute } from "@tanstack/react-router";
import { AgentPage } from "@/components/agent/agent-page";

export const Route = createFileRoute("/app/agent")({
  head: () => ({ meta: [{ title: "Agent IA · LeadCortex" }] }),
  component: AgentPage,
});
