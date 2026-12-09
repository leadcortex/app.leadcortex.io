// src/server/sequences/sequences.functions.ts

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import { GenerateSequenceInput } from "./generate-sequence.server";
import {
  createSequenceForRequest,
  deleteSequenceForRequest,
  enrollProspectsForRequest,
  generateAndSaveSequenceForRequest,
  getSequenceForRequest,
  listEnrollmentsForRequest,
  listSequencesForRequest,
  parseCreateSequence,
  parseEnroll,
  parsePreviewStep,
  parseSequenceId,
  parseUpdateSequence,
  previewStepForRequest,
  sendStatusForRequest,
  unenrollProspectsForRequest,
  updateSequenceForRequest,
} from "./sequences.server";

export const listSequences = createServerFn({ method: "GET" }).handler(async () =>
  listSequencesForRequest(getRequest()),
);

export const getSequence = createServerFn({ method: "GET" })
  .validator((data: unknown) => parseSequenceId(data))
  .handler(async ({ data }) => getSequenceForRequest(getRequest(), data));

export const createSequence = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseCreateSequence(data))
  .handler(async ({ data }) => createSequenceForRequest(getRequest(), data));

export const updateSequence = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseUpdateSequence(data))
  .handler(async ({ data }) => updateSequenceForRequest(getRequest(), data));

export const deleteSequence = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseSequenceId(data))
  .handler(async ({ data }) => deleteSequenceForRequest(getRequest(), data));

export const generateAndSaveSequence = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    const result = GenerateSequenceInput.safeParse(data);
    if (!result.success) throw new Error("Données invalides.");
    return result.data;
  })
  .handler(async ({ data }) => generateAndSaveSequenceForRequest(getRequest(), data));

export const listEnrollments = createServerFn({ method: "GET" })
  .validator((data: unknown) => parseSequenceId(data))
  .handler(async ({ data }) => listEnrollmentsForRequest(getRequest(), data));

export const enrollProspects = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseEnroll(data))
  .handler(async ({ data }) => enrollProspectsForRequest(getRequest(), data));

export const unenrollProspects = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseEnroll(data))
  .handler(async ({ data }) => unenrollProspectsForRequest(getRequest(), data));

export const previewSequenceStep = createServerFn({ method: "GET" })
  .validator((data: unknown) => parsePreviewStep(data))
  .handler(async ({ data }) => previewStepForRequest(getRequest(), data));

export const getSequenceSendStatus = createServerFn({ method: "GET" })
  .validator((data: unknown) => parseSequenceId(data))
  .handler(async ({ data }) => sendStatusForRequest(getRequest(), data));
