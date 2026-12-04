// frontend/components/mailbox/account-menu.tsx
// Changer de compte ou en connecter un autre.

import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CheckCircle2 } from "@/components/icons";
import type { MailAccountSummary, MailPhotos } from "@shared/types/mail-types";
import { mailFetch } from "./mail-api";
import { ProviderLogo } from "./provider-logos";
import { SenderAvatar } from "./sender-avatar";

export const usePhotos = (accountId: string) =>
  useQuery({
    queryKey: ["mail", accountId, "photos"],
    queryFn: () => mailFetch<MailPhotos>(`photos?accountId=${accountId}`),
    staleTime: 60 * 60 * 1000,
    retry: false,
  });

export function AccountAvatar({ account, size }: { account: MailAccountSummary; size: number }) {
  const photos = usePhotos(account.id);
  return <SenderAvatar name={account.address} photo={photos.data?.me} person size={size} />;
}

export function AccountMenu({
  accounts,
  current,
  onSelect,
  children,
}: {
  accounts: MailAccountSummary[];
  current: string;
  onSelect: (id: string) => void;
  children: ReactNode;
}) {
  const blocked = usePhotos(current).data?.contactsBlocked;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel>Comptes</DropdownMenuLabel>
        {accounts.map((account) => (
          <DropdownMenuItem
            key={account.id}
            className="gap-3"
            onSelect={() => onSelect(account.id)}
          >
            <AccountAvatar account={account} size={32} />
            <span className="min-w-0 flex-1 truncate">{account.address}</span>
            {account.id === current && <CheckCircle2 className="size-4 text-primary" />}
          </DropdownMenuItem>
        ))}
        {blocked && (
          <p className="px-2 py-1 text-xs text-muted-foreground">
            Photos des contacts refusées par Google : activez la People API, puis reconnectez le
            compte.
          </p>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Ajouter un compte</DropdownMenuLabel>
        <DropdownMenuItem asChild className="gap-3">
          <a href="/auth/gmail">
            <ProviderLogo provider="gmail" className="size-6 rounded-sm bg-white" />
            Gmail
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem disabled className="gap-3">
          <ProviderLogo provider="outlook" className="size-6 rounded-sm" />
          <span className="flex-1">Outlook</span>
          <span className="text-xs">pas encore disponible</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
