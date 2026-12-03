// src/server/directory/directory.functions.ts

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import {
  parseDirectoryUse,
  parseSearchDirectory,
  recordDirectoryUseForRequest,
  searchDirectoryForRequest,
} from "./directory.server";

export const searchCompanyDirectory = createServerFn({ method: "GET" })
  .validator((data: unknown) => parseSearchDirectory(data))
  .handler(async ({ data }) => searchDirectoryForRequest(getRequest(), data));

export const recordCompanyDirectoryUse = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseDirectoryUse(data))
  .handler(async ({ data }) => recordDirectoryUseForRequest(getRequest(), data));
