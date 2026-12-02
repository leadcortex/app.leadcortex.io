// frontend/components/common/keyboard-shortcuts-dialog.tsx

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useIsMobile } from "@/hooks/use-mobile";
import { MobileSheet } from "@/components/ui/mobile-sheet";
import { PEOPLE_FORM_SHORTCUTS } from "@/lib/people/shortcuts";

export type KeyboardShortcutsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

function ShortcutsList() {
  return (
    <ul className="divide-y divide-border">
      {PEOPLE_FORM_SHORTCUTS.map((s) => (
        <li key={s.keys} className="flex items-center justify-between gap-4 py-3">
          <span className="text-sm text-foreground">{s.label}</span>
          <kbd className="shrink-0 rounded-md border border-border bg-surface/60 px-2 py-1 font-mono text-xs">
            {s.keys}
          </kbd>
        </li>
      ))}
    </ul>
  );
}

export function KeyboardShortcutsDialog({ open, onOpenChange }: KeyboardShortcutsDialogProps) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <MobileSheet open={open} onOpenChange={onOpenChange} title="Raccourcis clavier">
        <div className="px-4 py-2">
          <ShortcutsList />
        </div>
      </MobileSheet>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-xl italic">Raccourcis clavier</DialogTitle>
          <DialogDescription className="sr-only">
            Raccourcis disponibles sur la fiche
          </DialogDescription>
        </DialogHeader>
        <ShortcutsList />
      </DialogContent>
    </Dialog>
  );
}
