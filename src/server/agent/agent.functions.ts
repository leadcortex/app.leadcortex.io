// src/server/agent/agent.functions.ts

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import { parseAgentRequest, planAgentForRequest } from "./agent.server";

export const planAgent = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseAgentRequest(data))
  .handler(async ({ data }) => planAgentForRequest(getRequest(), data));
