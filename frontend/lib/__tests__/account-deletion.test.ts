import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  user: null as null | { id: string },
  deleted: [] as string[],
  failTransaction: false,
  mailRows: [] as { access: string | null; refresh: string | null }[],
}));

vi.mock("@server/auth/auth.server", () => ({
  getCurrentUser: vi.fn(async () => state.user),
  isSameOriginRequest: (request: Request) =>
    request.headers.get("origin") === "https://app.example.test",
  expiredCookie: (name: string) => `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
  responseWithCookies: (response: Response, cookies: string[]) => {
    const headers = new Headers(response.headers);
    for (const c of cookies) headers.append("Set-Cookie", c);
    return new Response(response.body, { status: response.status, headers });
  },
}));

vi.mock("@server/mail/token-crypto.server", () => ({
  decryptToken: (value: string) => `plain:${value}`,
}));

vi.mock("@server/db/database.server", async () => {
  const schema = await import("@server/db/auth-schema");
  const nameOf = (table: unknown) =>
    (table as Record<symbol, string>)[Symbol.for("drizzle:Name")] ?? "unknown";
  const selectChain = (table: unknown) => ({
    where: async () => (table === schema.mailAccounts ? state.mailRows : []),
  });
  const tx = {
    delete: (table: unknown) => ({
      where: () => {
        state.deleted.push(nameOf(table));
        const done = Promise.resolve(undefined);
        return Object.assign(done, {
          returning: async () => [{ id: state.user?.id }],
        });
      },
    }),
  };
  return {
    getDatabase: () => ({
      select: () => ({ from: selectChain }),
      transaction: async (fn: (t: typeof tx) => Promise<unknown>) => {
        if (state.failTransaction) throw new Error("boom");
        return fn(tx);
      },
    }),
  };
});

import {
  deleteCurrentAccount,
  isValidDeletionConfirmation,
  revokeAllTokens,
} from "@server/account/account-deletion.server";

function deletionRequest(options: {
  origin?: string | null;
  contentType?: string;
  body?: string;
}): Request {
  const headers = new Headers();
  if (options.origin !== null) headers.set("origin", options.origin ?? "https://app.example.test");
  headers.set("content-type", options.contentType ?? "application/json");
  return new Request("https://app.example.test/api/me", {
    method: "DELETE",
    headers,
    body: options.body ?? JSON.stringify({ confirmation: "SUPPRIMER" }),
  });
}

describe("account deletion", () => {
  beforeEach(() => {
    state.user = { id: "11111111-1111-4111-8111-111111111111" };
    state.deleted = [];
    state.failTransaction = false;
    state.mailRows = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 200 })),
    );
  });

  it("accepts only the exact confirmation word", () => {
    expect(isValidDeletionConfirmation({ confirmation: "SUPPRIMER" })).toBe(true);
    expect(isValidDeletionConfirmation({ confirmation: "supprimer" })).toBe(false);
    expect(isValidDeletionConfirmation({})).toBe(false);
    expect(isValidDeletionConfirmation(null)).toBe(false);
    expect(isValidDeletionConfirmation(["SUPPRIMER"])).toBe(false);
  });

  it("rejects cross-origin requests and missing origin", async () => {
    expect((await deleteCurrentAccount(deletionRequest({ origin: "https://evil.test" }))).status).toBe(403);
    expect((await deleteCurrentAccount(deletionRequest({ origin: null }))).status).toBe(403);
    expect(state.deleted).toEqual([]);
  });

  it("rejects non-JSON bodies (form CSRF)", async () => {
    const res = await deleteCurrentAccount(
      deletionRequest({ contentType: "application/x-www-form-urlencoded", body: "confirmation=SUPPRIMER" }),
    );
    expect(res.status).toBe(415);
    expect(state.deleted).toEqual([]);
  });

  it("requires an authenticated user", async () => {
    state.user = null;
    expect((await deleteCurrentAccount(deletionRequest({}))).status).toBe(401);
    expect(state.deleted).toEqual([]);
  });

  it("requires the confirmation", async () => {
    const res = await deleteCurrentAccount(deletionRequest({ body: JSON.stringify({ confirmation: "oui" }) }));
    expect(res.status).toBe(422);
    expect(state.deleted).toEqual([]);
  });

  it("deletes every user table, revokes Gmail tokens and clears the session cookie", async () => {
    state.user = { id: "22222222-2222-4222-8222-222222222222" };
    state.mailRows = [{ access: "enc-a", refresh: "enc-r" }, { access: "enc-b", refresh: null }];
    const res = await deleteCurrentAccount(deletionRequest({}));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, googleAccessRevoked: true });
    expect(state.deleted).toEqual([
      "mail_accounts",
      "crm_records",
      "prospects",
      "user_api_keys",
      "user_settings",
      "sessions",
      "auth_sessions",
      "auth_accounts",
      "auth_identities",
      "users",
    ]);
    const revoked = vi.mocked(fetch).mock.calls.map((call) =>
      new URLSearchParams(String((call[1] as RequestInit).body)).get("token"),
    );
    expect(revoked.sort()).toEqual(["plain:enc-b", "plain:enc-r"]);
    expect(res.headers.get("set-cookie")).toContain("lc_session=; Path=/");
  });

  it("still deletes data when Google revocation fails, and says so", async () => {
    state.user = { id: "33333333-3333-4333-8333-333333333333" };
    state.mailRows = [{ access: null, refresh: "enc" }];
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network"); }));
    const res = await deleteCurrentAccount(deletionRequest({}));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, googleAccessRevoked: false });
    expect(state.deleted).toContain("users");
  });

  it("does not revoke anything if the database deletion fails", async () => {
    state.user = { id: "44444444-4444-4444-8444-444444444444" };
    state.mailRows = [{ access: null, refresh: "enc" }];
    state.failTransaction = true;
    const res = await deleteCurrentAccount(deletionRequest({}));
    expect(res.status).toBe(500);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rate-limits repeated attempts", async () => {
    state.user = { id: "55555555-5555-4555-8555-555555555555" };
    const bad = () => deletionRequest({ body: "{}" });
    for (let i = 0; i < 5; i += 1) expect((await deleteCurrentAccount(bad())).status).toBe(422);
    expect((await deleteCurrentAccount(bad())).status).toBe(429);
  });

  it("revokeAllTokens dedupes and counts failures", async () => {
    const revoke = vi.fn(async (t: string) => t !== "bad");
    expect(await revokeAllTokens(["a", "a", "bad", ""], revoke)).toBe(1);
    expect(revoke).toHaveBeenCalledTimes(2);
  });
});
