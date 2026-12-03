// src/server/map/map.functions.ts

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import {
  geocodeForRequest,
  mapContextForRequest,
  nearbyForRequest,
  parseGeocode,
  parseNearby,
  parsePlan,
  planForRequest,
} from "./map.server";

export const getMapContext = createServerFn({ method: "GET" }).handler(async () =>
  mapContextForRequest(getRequest()),
);

export const geocodePlaces = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseGeocode(data))
  .handler(async ({ data }) => geocodeForRequest(getRequest(), data));

export const findNearbyCompanies = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseNearby(data))
  .handler(async ({ data }) => nearbyForRequest(getRequest(), data));

export const planMapSearch = createServerFn({ method: "POST" })
  .validator((data: unknown) => parsePlan(data))
  .handler(async ({ data }) => planForRequest(getRequest(), data));
