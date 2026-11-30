// frontend/lib/ui/hold-timer.ts

export interface HoldTimerOptions {
  duration: number;
  onProgress: (p: number) => void;
  onComplete: () => void;
  now?: () => number;
  requestFrame?: (cb: (t: number) => void) => number;
  cancelFrame?: (id: number) => void;
}

export interface HoldTimer {
  start: () => void;
  cancel: () => void;
  reset: () => void;
  isDone: () => boolean;
}

export interface HoldPressOptions {
  timer: HoldTimer;
  /** Appelé quand l'utilisateur relâche trop vite : on lui rappelle de maintenir. */
  onHint: () => void;
  now?: () => number;
  /** En dessous de cette durée (ms), un relâchement est considéré comme un simple clic. */
  quickClickThreshold?: number;
}

export interface HoldPress {
  down: () => void;
  up: () => void;
}

/**
 * Relie les événements pointeur (appui / relâchement) à un HoldTimer.
 * Un relâchement avant la fin annule le maintien ; s'il s'agit d'un simple
 * clic rapide, on déclenche `onHint` pour expliquer qu'il faut maintenir.
 */
export function createHoldPress(opts: HoldPressOptions): HoldPress {
  const now = opts.now ?? (() => performance.now());
  const threshold = opts.quickClickThreshold ?? 300;
  let pressedAt: number | null = null;

  return {
    down() {
      if (pressedAt !== null || opts.timer.isDone()) return;
      pressedAt = now();
      opts.timer.start();
    },
    up() {
      if (pressedAt === null) return;
      const heldFor = now() - pressedAt;
      pressedAt = null;
      if (opts.timer.isDone()) return;
      opts.timer.cancel();
      if (heldFor < threshold) opts.onHint();
    },
  };
}

export function createHoldTimer(opts: HoldTimerOptions): HoldTimer {
  const now = opts.now ?? (() => performance.now());
  const requestFrame = opts.requestFrame ?? ((cb) => requestAnimationFrame(cb));
  const cancelFrame = opts.cancelFrame ?? ((id) => cancelAnimationFrame(id));
  let startedAt = 0;
  let done = false;
  let frame: number | null = null;

  const tick = (t: number) => {
    const p = Math.min(1, (t - startedAt) / opts.duration);
    opts.onProgress(p);
    if (p < 1) {
      frame = requestFrame(tick);
      return;
    }
    frame = null;
    done = true;
    opts.onComplete();
  };

  return {
    start() {
      if (done || frame !== null) return;
      startedAt = now();
      frame = requestFrame(tick);
    },
    cancel() {
      if (frame !== null) cancelFrame(frame);
      frame = null;
      if (!done) opts.onProgress(0);
    },
    reset() {
      if (frame !== null) cancelFrame(frame);
      frame = null;
      done = false;
      opts.onProgress(0);
    },
    isDone: () => done,
  };
}
