export type SecurityErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN_ACCOUNT"
  | "MISSING_CONFIGURATION"
  | "DATABASE_CONNECTIVITY"
  | "APPS_SCRIPT_GATEWAY"
  | "USER_INITIALIZATION"
  | "IDENTITY_CONFLICT";

export class UnauthorizedError extends Error {
  readonly code: SecurityErrorCode = "UNAUTHORIZED";
  constructor(message = "Authentication required") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenAccountError extends Error {
  readonly code: SecurityErrorCode = "FORBIDDEN_ACCOUNT";
  readonly reason?: string;
  constructor(
    message = "This Google account is not authorized for this Traco workspace",
    reason?: string
  ) {
    super(message);
    this.name = "ForbiddenAccountError";
    this.reason = reason;
  }
}

export class MissingConfigurationError extends Error {
  readonly code: SecurityErrorCode = "MISSING_CONFIGURATION";
  constructor(message = "Server configuration is incomplete for this environment.") {
    super(message);
    this.name = "MissingConfigurationError";
  }
}

export class DatabaseConnectivityError extends Error {
  readonly code: SecurityErrorCode = "DATABASE_CONNECTIVITY";
  constructor(message = "Unable to connect to the Google Sheets ledger right now.") {
    super(message);
    this.name = "DatabaseConnectivityError";
  }
}

export class AppsScriptGatewayError extends Error {
  readonly code: SecurityErrorCode = "APPS_SCRIPT_GATEWAY";
  constructor(message = "Unable to reach the Google Apps Script write gateway.") {
    super(message);
    this.name = "AppsScriptGatewayError";
  }
}

export class UserInitializationError extends Error {
  readonly code: SecurityErrorCode;
  constructor(
    message = "Unable to initialize your Traco account profile.",
    code: SecurityErrorCode = "USER_INITIALIZATION"
  ) {
    super(message);
    this.name = "UserInitializationError";
    this.code = code;
  }
}
