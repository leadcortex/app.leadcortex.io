// src/server/security/rate-limit.server.ts
//
// Limiteur de débit simple en mémoire (par instance). Suffisant pour bloquer un
// client qui boucle ; à remplacer par Redis si l'app tourne sur plusieurs
// instances.

const buckets = new Map<string, { windowStart: number; hits: number }>();
const MAX_BUCKETS = 50_000;

export function consumeRateLimit(key: string, max: number, windowMs = 60_000): void {
  const now = Date.now();
  if (buckets.size > MAX_BUCKETS) {
    for (const [k, b] of buckets) {
      if (now - b.windowStart >= windowMs) buckets.delete(k);
    }
  }
  const bucket = buckets.get(key);
  if (!bucket || now - bucket.windowStart >= windowMs) {
    buckets.set(key, { windowStart: now, hits: 1 });
    return;
  }
  bucket.hits += 1;
  if (bucket.hits > max) {
    throw new Error("Trop de requêtes, réessayez dans une minute.");
  }
}
