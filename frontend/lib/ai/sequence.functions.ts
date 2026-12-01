// frontend/lib/ai/sequence.functions.ts

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import {
  GenerateSequenceInput,
  generateSequenceForRequest,
} from "../../../src/server/sequences/generate-sequence.server";

export const generateSequence = createServerFn({ method: "POST" })
  .validator((data: unknown) => GenerateSequenceInput.parse(data))
  .handler(async ({ data }) => generateSequenceForRequest(getRequest(), data));
