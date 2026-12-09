// src/server/billing/beta.functions.ts

import { createServerFn } from "@tanstack/react-start";

import { betaInfo } from "./beta.server";

/** Public (page tarifs, barre latérale) : seulement « bêta en cours » et sa date de fin. */
export const getBeta = createServerFn({ method: "GET" }).handler(async () => betaInfo());
