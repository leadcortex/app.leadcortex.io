// src/server/auth/profile.server.ts

import { eq } from "drizzle-orm";

import { users } from "../db/auth-schema";
import { withUser } from "../db/with-user.server";
import { isSameOriginRequest, readLimitedBody } from "../http/web.server";
import { MAX_UPLOADED_AVATAR_LENGTH, isUploadedAvatar } from "./avatar-url.server";
import { getCurrentUser, publicUser, publicUserColumns } from "./session.server";

function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function errorResponse(message: string, status: number): Response {
  return json({ error: message }, status);
}

export async function handleProfileRequest(request: Request): Promise<Response> {
  if (request.method === "GET") {
    const user = await getCurrentUser(request);
    return user ? json({ user }) : errorResponse("Authentification requise.", 401);
  }

  if (request.method === "PATCH") {
    if (!isSameOriginRequest(request)) return errorResponse("Origine de requête invalide.", 403);
    const user = await getCurrentUser(request);
    if (!user) return errorResponse("Authentification requise.", 401);

    const rawBody = await readLimitedBody(request, MAX_UPLOADED_AVATAR_LENGTH + 4_096);
    if (rawBody === null) {
      return errorResponse("La requête est trop volumineuse.", 413);
    }

    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return errorResponse("Le corps JSON est invalide.", 400);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return errorResponse("Le profil fourni est invalide.", 400);
    }

    const input = body as Record<string, unknown>;
    if (
      (input.firstName !== undefined &&
        (typeof input.firstName !== "string" || input.firstName.length > 100)) ||
      (input.lastName !== undefined &&
        (typeof input.lastName !== "string" || input.lastName.length > 100))
    ) {
      return errorResponse("Le nom fourni est invalide.", 422);
    }
    if (
      input.avatarUrl !== undefined &&
      input.avatarUrl !== null &&
      !isUploadedAvatar(input.avatarUrl)
    ) {
      return errorResponse("La photo doit être une image PNG, JPG ou WebP.", 422);
    }

    const firstName =
      typeof input.firstName === "string" ? input.firstName.trim() || null : user.firstName;
    const lastName =
      typeof input.lastName === "string" ? input.lastName.trim() || null : user.lastName;
    const fullName = [firstName, lastName].filter(Boolean).join(" ") || null;
    const updated = await withUser(user.id, (tx) =>
      tx
        .update(users)
        .set({
          firstName,
          lastName,
          fullName,
          ...(input.avatarUrl !== undefined && { avatarUrl: input.avatarUrl as string | null }),
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id))
        .returning(publicUserColumns),
    );
    if (!updated[0]) return errorResponse("Profil introuvable.", 404);
    return json({ user: publicUser(updated[0]) });
  }

  return errorResponse("Méthode non autorisée.", 405);
}
