// src/server/onboarding/onboarding.itest.ts

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const session = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("../auth/session.server", () => ({ getCurrentUser: session.getCurrentUser }));

import { openSecret } from "../crypto/secret-box.server";
import { userApiKeys, userProfiles, users } from "../db/auth-schema";
import { getAuthDatabase } from "../db/database.server";
import { withUser } from "../db/with-user.server";
import {
  deleteApiKeyForRequest,
  getOnboardingForRequest,
  listApiKeysForRequest,
  saveOnboardingForRequest,
} from "./onboarding.server";

const userA = randomUUID();
const userB = randomUUID();
const keyOfA = `sk-ant-api03-CLAIR-A-${randomUUID()}`;
const keyOfB = `sk-proj-CLAIR-B-${randomUUID()}`;

function appOrigin(): string {
  const value = process.env.APP_URL;
  if (!value) throw new Error("APP_URL is required for this test.");
  return new URL(value).origin;
}

function requestAs(userId: string, origin = appOrigin()): Request {
  const request = new Request(new URL("/_serverFn/onboarding", appOrigin()), {
    method: "POST",
    headers: { origin, "x-test-user": userId },
  });
  return request;
}

beforeAll(async () => {
  session.getCurrentUser.mockImplementation(async (request: Request) => {
    const id = request.headers.get("x-test-user");
    return id ? { id } : null;
  });
  await getAuthDatabase()
    .insert(users)
    .values([
      { id: userA, email: `a-${userA}@onboarding.test` },
      { id: userB, email: `b-${userB}@onboarding.test` },
    ]);
});

afterAll(async () => {
  await getAuthDatabase()
    .delete(users)
    .where(inArray(users.id, [userA, userB]));
});

describe("questionnaire enregistré", () => {
  test("A enregistre ses réponses et sa clé ; la réponse ne contient que last4", async () => {
    const state = await saveOnboardingForRequest(requestAs(userA), {
      answers: { role: "Agence", icp: "CTO de PME", value: "Gain de temps", sector: null },
      apiKeys: { Anthropic: keyOfA },
      outcome: "completed",
    });
    expect(state).toEqual({
      profile: {
        role: "Agence",
        icp: "CTO de PME",
        channel: null,
        sector: null,
        goal: null,
        tone: null,
        value: "Gain de temps",
        objections: null,
      },
      done: true,
      keys: [{ provider: "Anthropic", last4: keyOfA.slice(-4) }],
    });
    expect(JSON.stringify(state)).not.toContain(keyOfA.slice(0, -4));
    expect(JSON.stringify(await getOnboardingForRequest(requestAs(userA)))).not.toContain(
      keyOfA.slice(0, -4),
    );
  });

  test("aucune colonne ne contient la clé en clair", async () => {
    const [profiles, keys] = await withUser(userA, async (tx) => [
      await tx.select().from(userProfiles),
      await tx.select().from(userApiKeys),
    ]);
    const stored = JSON.stringify([profiles, keys]);
    expect(stored).not.toContain(keyOfA);
    expect(stored).not.toContain("CLAIR-A");
    expect(keys).toHaveLength(1);
    expect(openSecret(keys[0]!.encryptedKey, `${userA}:Anthropic`)).toBe(keyOfA);
  });

  test("double envoi : une seule ligne de profil et de clé, la clé est remplacée", async () => {
    const replacement = `${keyOfA}-v2`;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await saveOnboardingForRequest(requestAs(userA), {
        answers: { tone: "Direct" },
        apiKeys: { Anthropic: replacement },
        outcome: "completed",
      });
    }
    const [profiles, keys] = await withUser(userA, async (tx) => [
      await tx.select().from(userProfiles),
      await tx.select().from(userApiKeys),
    ]);
    expect(profiles).toHaveLength(1);
    expect(profiles[0]).toMatchObject({ role: "Agence", tone: "Direct" });
    expect(keys).toHaveLength(1);
    expect(keys[0]!.last4).toBe(replacement.slice(-4));
    expect(openSecret(keys[0]!.encryptedKey, `${userA}:Anthropic`)).toBe(replacement);
  });

  test("un chiffré copié sur un autre utilisateur ne se déchiffre pas", async () => {
    const [ofA] = await withUser(userA, (tx) =>
      tx.select({ encryptedKey: userApiKeys.encryptedKey }).from(userApiKeys),
    );
    await withUser(userB, (tx) =>
      tx.insert(userApiKeys).values({
        userId: userB,
        provider: "Anthropic",
        encryptedKey: ofA!.encryptedKey,
        last4: "copy",
      }),
    );
    const [copied] = await withUser(userB, (tx) =>
      tx.select({ encryptedKey: userApiKeys.encryptedKey }).from(userApiKeys),
    );
    expect(copied!.encryptedKey).toBe(ofA!.encryptedKey);
    expect(() => openSecret(copied!.encryptedKey, `${userB}:Anthropic`)).toThrow(
      "Secret illisible.",
    );
    expect(() => openSecret(ofA!.encryptedKey, `${userA}:OpenAI`)).toThrow("Secret illisible.");
    await withUser(userB, (tx) => tx.delete(userApiKeys).where(eq(userApiKeys.userId, userB)));
  });

  test("B ne lit, n'écrit ni ne supprime rien de A", async () => {
    expect(await getOnboardingForRequest(requestAs(userB))).toEqual({
      profile: null,
      done: false,
      keys: [],
    });

    const afterSkip = await saveOnboardingForRequest(requestAs(userB), {
      answers: { role: "Founder solo" },
      apiKeys: { OpenAI: keyOfB },
      outcome: "skipped",
    });
    expect(afterSkip.done).toBe(true);
    expect(afterSkip.keys).toEqual([{ provider: "OpenAI", last4: keyOfB.slice(-4) }]);

    const afterDelete = await deleteApiKeyForRequest(requestAs(userB), { provider: "Anthropic" });
    expect(afterDelete.keys).toEqual([{ provider: "OpenAI", last4: keyOfB.slice(-4) }]);
    expect(await listApiKeysForRequest(requestAs(userB))).toEqual(afterDelete.keys);

    const ofA = await getOnboardingForRequest(requestAs(userA));
    expect(ofA.profile?.role).toBe("Agence");
    expect(ofA.keys.map((key) => key.provider)).toEqual(["Anthropic"]);
  });

  test("A supprime sa clé ; le profil reste", async () => {
    const state = await deleteApiKeyForRequest(requestAs(userA), { provider: "Anthropic" });
    expect(state.keys).toEqual([]);
    expect(state.done).toBe(true);
    const ofB = await getOnboardingForRequest(requestAs(userB));
    expect(ofB.keys.map((key) => key.provider)).toEqual(["OpenAI"]);
  });

  test("origine étrangère et absence de session refusées, rien n'est écrit", async () => {
    await expect(
      saveOnboardingForRequest(requestAs(userA, "https://attaquant.example"), {
        answers: { role: "Pirate" },
        outcome: "completed",
      }),
    ).rejects.toThrow("Origine de requête invalide.");
    await expect(
      deleteApiKeyForRequest(requestAs(userB, "https://attaquant.example"), { provider: "OpenAI" }),
    ).rejects.toThrow("Origine de requête invalide.");
    await expect(
      saveOnboardingForRequest(requestAs(""), {
        answers: { role: "Anonyme" },
        outcome: "completed",
      }),
    ).rejects.toThrow("Authentification requise.");
    await expect(getOnboardingForRequest(requestAs(""))).rejects.toThrow(
      "Authentification requise.",
    );

    expect((await getOnboardingForRequest(requestAs(userA))).profile?.role).toBe("Agence");
    expect((await getOnboardingForRequest(requestAs(userB))).keys).toHaveLength(1);
  });

  test("supprimer l'utilisateur supprime son profil et ses clés", async () => {
    await getAuthDatabase().delete(users).where(eq(users.id, userB));
    const [profiles, keys] = await withUser(userB, async (tx) => [
      await tx.select().from(userProfiles),
      await tx.select().from(userApiKeys),
    ]);
    expect(profiles).toEqual([]);
    expect(keys).toEqual([]);
  });
});
