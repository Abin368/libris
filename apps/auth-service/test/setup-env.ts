// Test-only defaults so the e2e suites can boot AppModule without a developer
// having to configure a JWT secret. Real environment variables (and therefore
// anything a developer exported) take precedence. This is not a real secret.
process.env.JWT_ACCESS_SECRET ??=
  'e2e-only-jwt-secret-not-used-anywhere-else-0123456789';
