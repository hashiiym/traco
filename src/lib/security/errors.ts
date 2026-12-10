export class UnauthorizedError extends Error {
  constructor(message = "Authentication required") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenAccountError extends Error {
  constructor(message = "This Google account is not authorized for this Traco workspace") {
    super(message);
    this.name = "ForbiddenAccountError";
  }
}
