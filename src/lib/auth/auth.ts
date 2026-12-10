import NextAuth from "next-auth";
import {
  authorizeAccountAccess,
  buildAuthConfig,
  getNormalizedAllowedEmail,
  getSafeAuthDiagnostics,
  isGoogleOAuthConfigured,
  isLocalDevAuthEnabled,
  isProductionRuntime,
  logAuthRejection,
  type AccountAccessDecision,
  type AuthRejectionReason,
  type SafeAuthDiagnostics,
} from "./config";

export {
  authorizeAccountAccess,
  buildAuthConfig,
  getNormalizedAllowedEmail,
  getSafeAuthDiagnostics,
  isGoogleOAuthConfigured,
  isLocalDevAuthEnabled,
  isProductionRuntime,
  logAuthRejection,
  type AccountAccessDecision,
  type AuthRejectionReason,
  type SafeAuthDiagnostics,
};

export const { handlers, auth, signIn, signOut } = NextAuth(() =>
  buildAuthConfig()
);
