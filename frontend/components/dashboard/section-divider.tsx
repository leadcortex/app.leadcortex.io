// frontend/components/dashboard/section-divider.tsx

export function SectionDivider({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-4">
      <span aria-hidden className="h-px flex-1 bg-border" />
      <h2 className="text-center text-sm font-semibold text-muted-foreground">{label}</h2>
      <span aria-hidden className="h-px flex-1 bg-border" />
    </div>
  );
}
