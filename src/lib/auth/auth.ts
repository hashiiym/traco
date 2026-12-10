import NextAuth from "next-auth";
import {
  buildAuthConfig,
  getSafeAuthDiagnostics,
  isGoogleOAuthConfigured,
  isLocalDevAuthEnabled,
  isProductionRuntime,
  type SafeAuthDiagnostics,
} from "./config";

export {
  buildAuthConfig,
  getSafeAuthDiagnostics,
  isGoogleOAuthConfigured,
  isLocalDevAuthEnabled,
  isProductionRuntime,
  type SafeAuthDiagnostics,
};

export const { handlers, auth, signIn, signOut } = NextAuth(() =>
  buildAuthConfig()
);
