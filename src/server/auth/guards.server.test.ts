// src/server/auth/guards.server.test.ts

import { beforeEach, describe, expect, it, vi } from "vitest";

import { requireOnboardedUserForRequest } from "./guards.server";

const mocks = vi.hoisted(() => ({ getCurrentUser: vi.fn(), getOnboarding: vi.fn() }));

vi.mock("./session.server", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("../onboarding/onboarding.server", () => ({
  getOnboardingForRequest: mocks.getOnboarding,
}));

const request = new Request("http://localhost:3000/app");

async function redirectTarget(): Promise<string> {
  const thrown = await requireOnboardedUserForRequest(request).then(
    () => null,
    (error: { options?: { to?: string } }) => error,
  );
  return thrown?.options?.to ?? "aucune";
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getCurrentUser.mockResolvedValue({ id: "u1" });
});

describe("requireOnboardedUserForRequest", () => {
  it("renvoie vers /login sans session, sans lire le questionnaire", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    expect(await redirectTarget()).toBe("/login");
    expect(mocks.getOnboarding).not.toHaveBeenCalled();
  });

  it("renvoie vers /onboarding si le questionnaire n'est ni terminé ni passé", async () => {
    mocks.getOnboarding.mockResolvedValue({ profile: null, done: false, keys: [] });
    expect(await redirectTarget()).toBe("/onboarding");
  });

  it.each(["terminé", "passé"])("laisse entrer quand le questionnaire est %s", async () => {
    mocks.getOnboarding.mockResolvedValue({ profile: {}, done: true, keys: [] });
    await expect(requireOnboardedUserForRequest(request)).resolves.toEqual({ id: "u1" });
  });
});
