// Test-only defaults so the e2e suites can boot AppModule on a machine (or CI
// runner) without any .env file. Real environment variables, and therefore
// anything a developer exported, take precedence. The proxy tests point the
// gateway at a local mock server, so this URL is never contacted.
process.env.POSTGRES_HOST ??= 'localhost';
process.env.POSTGRES_PORT ??= '5435';
process.env.AUTH_SERVICE_URL ??= 'http://127.0.0.1:3001';
