// src/server/security/rate-limit.server.ts
//
// Limiteur de débit en mémoire (fenêtre glissante par clé).
// Suffisant pour une instance unique ; en multi-instance, remplacer le stockage
// par Redis (REDIS_URL) pour partager les compteurs entre les processus.

export type RateLimitRule = {
  /** Nombre maximal de requêtes autorisées dans la fenêtre. */
  limit: number;
  /** Durée de la fenêtre en millisecondes. */
  windowMs: number;
};

export type RateLimitResult =
  { allowed: true; remaining: number } | { allowed: false; retryAfterMs: number };

export type RateLimiter = {
  /** Enregistre une tentative pour `key` si toutes les règles l'autorisent. */
  consume(key: string): RateLimitResult;
  /** Vide les compteurs (tests). */
  reset(): void;
};

const MAX_TRACKED_KEYS = 10_000;

export function createRateLimiter(
  rules: RateLimitRule[],
  now: () => number = Date.now,
): RateLimiter {
  if (rules.length === 0) throw new Error("Au moins une règle de limitation est requise.");
  for (const rule of rules) {
    if (!Number.isInteger(rule.limit) || rule.limit < 1 || rule.windowMs <= 0) {
      throw new Error("Règle de limitation invalide.");
    }
  }

  const longestWindow = Math.max(...rules.map((rule) => rule.windowMs));
  const hits = new Map<string, number[]>();

  function prune(timestamps: number[], current: number): number[] {
    const cutoff = current - longestWindow;
    let index = 0;
    while (index < timestamps.length && timestamps[index]! <= cutoff) index += 1;
    return index === 0 ? timestamps : timestamps.slice(index);
  }

  function evictIfNeeded(current: number) {
    if (hits.size < MAX_TRACKED_KEYS) return;
    for (const [key, timestamps] of hits) {
      const kept = prune(timestamps, current);
      if (kept.length === 0) hits.delete(key);
      else hits.set(key, kept);
    }
    // Toujours plein : on retire les clés les plus anciennes (ordre d'insertion).
    while (hits.size >= MAX_TRACKED_KEYS) {
      const oldest = hits.keys().next().value;
      if (oldest === undefined) break;
      hits.delete(oldest);
    }
  }

  return {
    consume(key) {
      const current = now();
      const timestamps = prune(hits.get(key) ?? [], current);

      let retryAfterMs = 0;
      let remaining = Number.POSITIVE_INFINITY;
      for (const rule of rules) {
        const cutoff = current - rule.windowMs;
        const inWindow = timestamps.filter((t) => t > cutoff);
        if (inWindow.length >= rule.limit) {
          const oldestBlocking = inWindow[inWindow.length - rule.limit]!;
          retryAfterMs = Math.max(retryAfterMs, oldestBlocking + rule.windowMs - current);
        } else {
          remaining = Math.min(remaining, rule.limit - inWindow.length - 1);
        }
      }

      if (retryAfterMs > 0) {
        hits.set(key, timestamps);
        return { allowed: false, retryAfterMs };
      }

      if (!hits.has(key)) evictIfNeeded(current);
      timestamps.push(current);
      hits.delete(key);
      hits.set(key, timestamps);
      return { allowed: true, remaining };
    },
    reset() {
      hits.clear();
    },
  };
}

export function formatRetryAfter(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.ceil(minutes / 60)} h`;
}

// Limiteur simple à fenêtre fixe, utilisé par les paramètres, les clés API et
// les sessions. Lève une erreur quand la limite est dépassée.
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
