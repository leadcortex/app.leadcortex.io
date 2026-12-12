// src/server/auth/dev-login.server.ts

import { randomBytes } from "node:crypto";

import { hashPassword } from "better-auth/crypto";

import { getBetterAuth } from "./better-auth.server";
import { isLocalApp, isLocalHost } from "./local-app.server";

/** Compte de test utilisé seulement sur l'ordinateur (APP_URL en localhost). */
export const LOCAL_TEST_EMAIL = "local@leadcortex.test";
/** Compte séparé qui porte les données de démonstration des captures de l'accueil (?compte=demo). */
export const LOCAL_DEMO_EMAIL = "demo@leadcortex.test";

function isLocalRequest(request: Request): boolean {
  return isLocalHost(new URL(request.url).hostname);
}

/**
 * Connexion rapide en local : crée (ou reprend) le compte de test, lui donne un
 * mot de passe neuf, ouvre la session et renvoie vers /app. Refusé partout
 * ailleurs qu'en localhost.
 */
export async function handleDevLogin(request: Request): Promise<Response> {
  if (!isLocalApp() || !isLocalRequest(request)) {
    return new Response("Not found", { status: 404 });
  }

  const demo = new URL(request.url).searchParams.get("compte") === "demo";
  const email = demo ? LOCAL_DEMO_EMAIL : LOCAL_TEST_EMAIL;
  const auth = getBetterAuth();
  const ctx = await auth.$context;
  const password = randomBytes(24).toString("base64url");
  const hash = await hashPassword(password);

  const found = await ctx.internalAdapter.findUserByEmail(email, {
    includeAccounts: true,
  });
  if (!found) {
    const user = await ctx.internalAdapter.createUser(
      {
        email,
        name: demo ? "Julie Martin" : "Compte local",
        emailVerified: true,
      },
      { method: "email-password" },
    );
    await ctx.internalAdapter.linkAccount({
      userId: user.id,
      providerId: "credential",
      accountId: user.id,
      password: hash,
    });
  } else {
    if (!found.user.emailVerified) {
      await ctx.internalAdapter.updateUser(found.user.id, { emailVerified: true });
    }
    const hasPassword = found.accounts.some((a) => a.providerId === "credential");
    if (hasPassword) await ctx.internalAdapter.updatePassword(found.user.id, hash);
    else
      await ctx.internalAdapter.linkAccount({
        userId: found.user.id,
        providerId: "credential",
        accountId: found.user.id,
        password: hash,
      });
  }

  const signIn = await auth.api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  if (!signIn.ok) return signIn;

  const headers = new Headers({ location: "/app" });
  for (const cookie of signIn.headers.getSetCookie()) headers.append("set-cookie", cookie);
  return new Response(null, { status: 302, headers });
}
