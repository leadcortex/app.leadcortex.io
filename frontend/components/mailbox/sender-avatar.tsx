// frontend/components/mailbox/sender-avatar.tsx
// Photo si elle existe ; sinon silhouette pour une personne, lettre pour une entreprise.

import { useState } from "react";
import { LetterAvatar } from "@/components/ui/letter-avatar";

export function SenderAvatar({
  name,
  photo,
  person,
  size = 40,
}: {
  name: string;
  photo?: string | null;
  person: boolean;
  size?: number;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  if (photo && photo !== broken) {
    return (
      <img
        src={photo}
        alt=""
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setBroken(photo)}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  if (!person) return <LetterAvatar name={name} size={size} shape="circle" />;
  return (
    <svg
      viewBox="0 0 40 40"
      width={size}
      height={size}
      aria-hidden="true"
      className="shrink-0 rounded-full bg-muted text-muted-foreground"
    >
      <circle cx="20" cy="15" r="7" fill="currentColor" />
      <path d="M7 37a13 13 0 0 1 26 0v3H7Z" fill="currentColor" />
    </svg>
  );
}
