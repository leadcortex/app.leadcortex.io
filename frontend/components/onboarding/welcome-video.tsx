// frontend/components/onboarding/welcome-video.tsx

import { useEffect, useRef, useState } from "react";
import { Play } from "@/components/icons";

// Vidéo de bienvenue. Si l'utilisateur préfère moins d'animations : pas d'autoplay, bouton lecture.
export function WelcomeVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const [reduced, setReduced] = useState(false);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  const manual = reduced && !started;

  return (
    <div className="relative mb-6 aspect-video w-full overflow-hidden rounded-xl border border-border bg-primary/[0.08]">
      <video
        ref={ref}
        src="/videos/bienvenue.mp4"
        poster="/videos/bienvenue-poster.jpg"
        aria-label="Vidéo de bienvenue : les étapes pour lancer votre prospection avec Sonavit"
        muted
        autoPlay={!reduced}
        loop
        playsInline
        preload="metadata"
        controls={reduced && started}
        className="absolute inset-0 size-full object-cover"
      />
      {manual && (
        <button
          type="button"
          aria-label="Lire la vidéo de bienvenue"
          onClick={() => {
            setStarted(true);
            void ref.current?.play();
          }}
          className="absolute inset-0 flex items-center justify-center bg-foreground/10 transition-colors hover:bg-foreground/20 focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span className="flex size-14 items-center justify-center rounded-full bg-background text-foreground shadow-sm">
            <Play className="size-6" />
          </span>
        </button>
      )}
    </div>
  );
}
