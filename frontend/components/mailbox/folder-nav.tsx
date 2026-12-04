// frontend/components/mailbox/folder-nav.tsx
// Barre latérale façon Gmail, partagée entre l'ordinateur et le tiroir du téléphone.

import { Button } from "@/components/ui/button";
import {
  AlertTriangle,
  Bookmark,
  FileText,
  Inbox,
  Info,
  Mail,
  Pencil,
  Send,
  Star,
  Tag,
  Trash2,
  Users,
  type Icon,
} from "@/components/icons";
import { cn } from "@/lib/core/utils";
import type { MailAccountSummary, MailCategory, MailLabel } from "@shared/types/mail-types";

export const CATEGORIES: Array<{ id: MailCategory; name: string; icon: Icon }> = [
  { id: "primary", name: "Principale", icon: Inbox },
  { id: "promotions", name: "Promotions", icon: Tag },
  { id: "social", name: "Réseaux sociaux", icon: Users },
  { id: "updates", name: "Notifications", icon: Info },
];

const FOLDER_ICONS: Record<string, Icon> = {
  INBOX: Inbox,
  STARRED: Star,
  IMPORTANT: Bookmark,
  SENT: Send,
  DRAFT: FileText,
  ALL: Mail,
  SPAM: AlertTriangle,
  TRASH: Trash2,
};

function Item({
  icon: ItemIcon,
  name,
  count,
  active,
  indent,
  onClick,
}: {
  icon: Icon;
  name: string;
  count?: number;
  active: boolean;
  indent?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={cn(
        "flex min-h-11 w-full items-center gap-4 rounded-r-full pr-4 pl-6 text-left text-sm md:min-h-8",
        indent && "pl-12",
        active ? "bg-primary/15 font-semibold" : "hover:bg-muted",
      )}
    >
      <ItemIcon className="size-4 shrink-0" />
      <span className="flex-1 truncate">{name}</span>
      {Boolean(count) && <span className="text-xs tabular-nums">{count}</span>}
    </button>
  );
}

export function FolderNav({
  labels,
  label,
  category,
  accounts,
  account,
  onFolder,
  onCategory,
  onAccount,
  onCompose,
  showCategories,
}: {
  labels: MailLabel[];
  /** Dossier ouvert, ou null pendant une recherche. */
  label: string | null;
  category: MailCategory;
  accounts: MailAccountSummary[];
  account: MailAccountSummary;
  onFolder: (id: string) => void;
  onCategory: (id: MailCategory) => void;
  onAccount: (id: string) => void;
  onCompose?: () => void;
  showCategories?: boolean;
}) {
  return (
    <nav aria-label="Dossiers" className="flex h-full min-h-0 flex-col py-2 pr-2">
      {onCompose && account.canWrite && (
        <Button className="mb-4 ml-2 h-12 self-start rounded-2xl px-6" onClick={onCompose}>
          <Pencil className="size-4" /> Nouveau message
        </Button>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {labels.map((item) => (
          <div key={item.id}>
            <Item
              icon={FOLDER_ICONS[item.id] ?? Tag}
              name={item.name}
              count={item.unread}
              active={item.id === label && !(showCategories && item.id === "INBOX")}
              onClick={() => onFolder(item.id)}
            />
            {showCategories &&
              item.id === "INBOX" &&
              CATEGORIES.map((entry) => (
                <Item
                  key={entry.id}
                  indent
                  icon={entry.icon}
                  name={entry.name}
                  active={label === "INBOX" && category === entry.id}
                  onClick={() => onCategory(entry.id)}
                />
              ))}
          </div>
        ))}
      </div>
      <div className="space-y-2 pt-4 pl-6">
        {accounts.length > 1 ? (
          <select
            aria-label="Compte Gmail"
            value={account.id}
            onChange={(event) => onAccount(event.target.value)}
            className="w-full rounded-lg border border-border bg-background p-2 text-xs"
          >
            {accounts.map((item) => (
              <option key={item.id} value={item.id}>
                {item.address}
              </option>
            ))}
          </select>
        ) : (
          <p className="truncate text-xs text-muted-foreground">{account.address}</p>
        )}
        <a href="/auth/gmail" className="block text-xs underline underline-offset-2">
          Ajouter un compte
        </a>
      </div>
    </nav>
  );
}
