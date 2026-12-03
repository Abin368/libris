export interface AuthenticatedUser {
  readonly id: string;
}

export interface AuthenticatedRequest {
  headers: { authorization?: string | string[] };
  user?: AuthenticatedUser;
}
