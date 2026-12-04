// frontend/components/mailbox/attachment-strip.tsx
// Pièces jointes comme dans l'assistant IA : une seule ligne qui défile, un clic ouvre la
// visionneuse (qui sait aussi télécharger).

import { useRef, useState } from "react";
import { AttachmentPillRow } from "@/components/ai-assistant/attachment-pill";
import { FileViewer, type EditedFile } from "@/components/file-viewer/file-viewer";
import type { Shape } from "@/components/file-viewer/annotations";

export type StripFile = { id: string; name: string; size: number };

type Resolve = (id: string) => Promise<Blob | null>;

export function AttachmentViewer({
  files,
  index,
  onIndexChange,
  onClose,
  resolve,
}: {
  files: StripFile[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  resolve: Resolve;
}) {
  const annotations = useRef(new Map<string, Shape[]>());
  const edits = useRef(new Map<string, EditedFile>());
  return (
    <FileViewer
      files={files}
      index={index}
      onIndexChange={onIndexChange}
      onClose={onClose}
      resolve={(file) => resolve(file.id)}
      store={annotations.current}
      edits={edits.current}
    />
  );
}

export function AttachmentStrip({
  files,
  resolve,
  onRemove,
  onOpen,
}: {
  files: StripFile[];
  resolve: Resolve;
  onRemove?: (id: string) => void;
  /** Fourni quand le parent affiche lui-même la visionneuse (fenêtre d'écriture). */
  onOpen?: (index: number) => void;
}) {
  const [index, setIndex] = useState<number | null>(null);
  return (
    <div className="min-w-0">
      <AttachmentPillRow
        variant="input"
        attachments={files.map((file) => ({ ...file, kind: "document" as const }))}
        onOpen={onOpen ?? setIndex}
        onRemove={onRemove}
      />
      {index !== null && files[index] && (
        <AttachmentViewer
          files={files}
          index={index}
          onIndexChange={setIndex}
          onClose={() => setIndex(null)}
          resolve={resolve}
        />
      )}
    </div>
  );
}
