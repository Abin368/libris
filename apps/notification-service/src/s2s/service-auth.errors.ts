/** Transient Auth Service / network failure; safe to retry later. */
export class ServiceAuthTransientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ServiceAuthTransientError';
  }
}

/** Misconfiguration or permanent authorization failure; do not retry blindly. */
export class ServiceAuthConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ServiceAuthConfigurationError';
  }
}

/** Internal signal: refresh the service token and retry the request once. */
export class ServiceAuthUnauthorizedRetryError extends Error {
  constructor() {
    super('Service token was rejected; refresh and retry');
    this.name = 'ServiceAuthUnauthorizedRetryError';
  }
}
