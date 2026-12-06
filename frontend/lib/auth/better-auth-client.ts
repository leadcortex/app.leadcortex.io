// frontend/lib/auth/better-auth-client.ts

import { twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

export const betterAuthClient = createAuthClient({ plugins: [twoFactorClient()] });
