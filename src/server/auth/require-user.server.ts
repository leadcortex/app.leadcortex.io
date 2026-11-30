// src/server/auth/require-user.server.ts
//
// Garde commune des fonctions serveur : session valide obligatoire et, pour les
// écritures, requête de la même origine (protection CSRF).

import { getRequest } from "@tanstack/react-start/server";

import { getCurrentUser, isSameOriginRequest, type PublicUser } from "./auth.server";
import { users } from "../db/auth-schema";
import { getDatabase } from "../db/database.server";

const DEVELOPMENT_USER_ID = "00000000-0000-4000-8000-000000000001";

export async function requireUser(options: { mutation: boolean }): Promise<PublicUser> {
  const request = getRequest();
  if (options.mutation && !isSameOriginRequest(request)) {
    throw new Error("Origine de requête invalide.");
  }
  const user = await getCurrentUser(request);
  if (!user) throw new Error("Authentification requise.");

  // Le compte de test local n'existe pas dans la table users : on le crée à la
  // volée pour respecter les clés étrangères. Jamais en production.
  if (process.env.NODE_ENV === "development" && user.id === DEVELOPMENT_USER_ID) {
    await getDatabase()
      .insert(users)
      .values({ id: user.id, email: user.email, fullName: user.name })
      .onConflictDoNothing();
  }
  return user;
}
