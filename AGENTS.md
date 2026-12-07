You are joining the development of Libris, a book discovery, tracking, and social reading application.

You will work alongside the existing project owner to build, improve, test, and eventually deploy the application.

This document defines the product vision, technical architecture, development standards, security rules, and collaboration expectations.

These guidelines are mandatory unless the project owner explicitly approves a change.
Libris is a book-focused social discovery and tracking platform.

Think of it as a combination of:
- TV Time, but for books.
- Goodreads-style personal book tracking.
- Book discovery and recommendations.
- Reading progress tracking.
- Social reading activities.
- Ratings and reviews.
Users should be able to:
1. Register and authenticate.
2. Discover books and browse categories.
3. Search books by title, author, or ISBN.
4. View book information and covers.
5. Save books to their personal library.
6. Organise books by reading status.
7. Track reading progress.
8. Mark books as completed.
9. Rate and review books.
10. Follow other readers.
11. View reading activity feeds.
12. Receive notifications.
13. Discover personalised book recommendations.
The application should feel like a premium digital library, not a generic CRUD application.
The current design direction is:
- Deep black / dark backgrounds.
- Golden-yellow accent colour.
- White primary text.
- Muted secondary text.
- Large, readable typography.
- Attractive book covers.
- Full-width responsive layouts.
- Premium, subtle animations.
- Clear navigation and minimal unnecessary buttons.
The visual identity should be consistent across all pages.

Do not introduce a completely different design system without approval.
Frontend location:

apps/web

Port:

3004

The frontend communicates with the backend through the API Gateway, not directly with individual microservices.
Backend services use NestJS with Fastify and ESM.

Use .js extensions in relative TypeScript imports where required by the existing NodeNext configuration.

Do not introduce Express-specific patterns into the existing Fastify services.
Node.js version currently used: Node 24.x.

pnpm version currently used: pnpm 9.x.

Always inspect the repository's actual package and lockfile versions before changing dependencies.
The repository follows a pnpm workspace architecture.

Main structure:

apps/
- web
- api-gateway
- auth-service
- user-service
- book-catalog-service
- reading-service
- review-service
- social-service
- recommendation-service
- notification-service
packages/
- Shared packages and reusable code.
infrastructure/
- Docker and infrastructure configuration.
Root configuration:
- package.json
- pnpm-workspace.yaml
- tsconfig files
- Service-specific configuration files.
Do not assume that the root package runs Turbo. Inspect the actual scripts before using commands.

Use pnpm workspace commands and the scripts defined by each application.
Libris uses independently owned backend services.

Each service owns its business logic and database.
1. Each service owns its own business logic.
2. Each service owns its own database.
3. Never directly access another service's database.
4. Never create cross-service database foreign keys.
5. Services communicate through APIs or asynchronous events.
6. Do not put business logic in the API Gateway.
7. Do not make the Gateway responsible for verifying JWTs; upstream services perform token verification.
8. Do not introduce unnecessary synchronous service-to-service calls.
9. Do not create additional microservices without an architectural reason and project-owner approval.
The API Gateway is an explicit HTTP proxy.

It forwards requests to the appropriate service, handles routing, allowed headers, timeouts, and configured rate limits.

Do not introduce a wildcard proxy that forwards arbitrary requests.
Authentication is implemented using JWT.
- Auth Service signs access tokens using ES256.
- Access token lifetime: 15 minutes.
- Refresh tokens are stored hashed in the database.
- Refresh tokens are rotated.
- Refresh-token replay detection and revocation are implemented.
- Refresh tokens are delivered using an HttpOnly cookie.
- JWT issuer: libris-auth.
- JWT audience: libris-api.
- Other services verify tokens locally using the public key.
- Gateway forwards the Authorization header to downstream services.
- Never trust a user ID supplied by the frontend.
- Derive the authenticated user ID from the verified JWT subject.
- Use ownership checks for user-owned resources.
- Never expose passwords, refresh tokens, JWT private keys, or secret values.
- Never store raw refresh tokens in the database.
- Never disable authentication to make development easier.
- Never weaken role checks.
- Never expose admin operations to normal users.
- Never trust frontend-only authorization.
- Validate request bodies, query parameters, and path parameters.
- Keep rate limiting enabled for sensitive authentication routes.
- Do not log tokens or credentials.
- Do not commit secrets to Git.
Admin authorization must be enforced by the backend, not merely by hiding frontend navigation.

The existing user roles include USER and ADMIN.
PostgreSQL is used for persistence.

Each service has a separate logical database.

Existing databases:
- auth_db
- user_db
- book_db
- reading_db
- review_db
- social_db
- recommendation_db
- notification_db
All services must preserve database ownership.
This is extremely important.

Never run the following without explicit project-owner approval:
- Database reset.
- Database deletion.
- Database recreation.
- Destructive migrations.
- Dropping tables or columns.
- Truncating tables.
- Deleting existing production or development data.
- Running seed scripts that overwrite existing records.
Before applying a migration:
1. Inspect the existing Prisma schema.
2. Inspect migration history.
3. Determine whether the migration is additive or destructive.
4. Explain its impact.
5. Obtain approval if it affects an existing database.
6. Apply only the approved migration.
7. Verify existing records remain intact.
Never use prisma migrate reset on an existing project database.

Do not use db push as a shortcut for managing the established migration history.
The frontend uses same-origin /api requests.

The Next.js application rewrites API requests to the Gateway using the configured gateway origin.

Gateway responsibilities:
- Explicit route mapping.
- Proxying requests.
- Forwarding Authorization headers.
- Handling configured request timeouts.
- Applying gateway-level rate limits.
- Maintaining request correlation where implemented.
The Gateway must not:
- Implement book business logic.
- Query service databases.
- Become a second authentication authority.
- Bypass downstream service authorization.
- Expose unrestricted proxy endpoints.
When adding a new backend endpoint:
1. Implement it in the owning service.
2. Add the appropriate gateway route.
3. Verify request and response contracts.
4. Integrate it through the frontend API client.
5. Add tests at the relevant layers.
RabbitMQ is used for asynchronous domain events.

The event exchange is:

libris.events

The architecture uses transactional outbox patterns where implemented.
Reading and Review services publish events consumed by Social Service.

Examples:
- BookAddedToLibrary.v1
- ReadingStarted.v1
- ReadingProgressUpdated.v1
- BookCompleted.v1
- ReviewPublished.v1
- ReviewUnpublished.v1
Social Service publishes follow/unfollow events.

Examples:
- UserFollowed.v1
- UserUnfollowed.v1
Notification Service consumes relevant events and creates notifications.
- Use versioned event names.
- Make consumers idempotent.
- Handle duplicate delivery.
- Use manual acknowledgement where implemented.
- Preserve retry and dead-letter queue behaviour.
- Do not assume exactly-once message delivery.
- Do not perform long-running work inside HTTP requests when an event is appropriate.
- Preserve transactional outbox guarantees.
- Do not publish an event before the associated database transaction commits.
Do not replace RabbitMQ with Kafka or another broker without architectural approval.
Google Books is the current primary book provider.

The Book Catalog Service is responsible for:
- Search.
- Discovery shelves.
- Book details.
- Book imports.
- Provider volume ID mapping.
- ISBN mapping.
- Cover metadata.
- Admin cover overrides.
- Cover reports.
The frontend must not call Google Books directly.

All provider calls must go through the Book Catalog Service and API Gateway.
- Deduplicate using provider volume ID and ISBN where appropriate.
- Do not import books simply because they appear in search results.
- Import only when required by the existing application flow.
- Preserve provider metadata.
- Do not overwrite administrator cover overrides during imports.
- Avoid creating duplicate editions unnecessarily.
- Validate ISBN-10 and ISBN-13.
- Do not invent publication dates, authors, ratings, or cover URLs.
Google Books has limitations around new-release data and publication dates. Do not represent provider data as a complete global bestseller or release feed.
The frontend should remain modular and maintainable.
- Use reusable components.
- Keep components focused on one responsibility.
- Separate presentation from business logic.
- Avoid large components containing unrelated behaviours.
- Reuse existing shared components before creating duplicates.
- Use TypeScript types rather than any.
- Handle loading, error, empty, and success states.
- Ensure mobile responsiveness.
- Preserve accessibility.
Use TanStack Query for server state.
- Use meaningful query keys.
- Configure appropriate stale times.
- Avoid unnecessary invalidation.
- Handle optimistic updates carefully.
- Keep pagination stable.
- Avoid fetching the same data multiple times.
- Do not put server state into Zustand without a clear reason.
Use Zustand for appropriate client-side state, not as a replacement for TanStack Query.
- Follow existing design tokens.
- Keep black and golden-yellow design consistency.
- Avoid arbitrary inline styles.
- Prefer reusable CSS utilities or existing Tailwind conventions.
- Keep typography readable.
- Do not introduce excessive animations.
- Use semantic HTML.
- Add labels to interactive controls.
- Support keyboard navigation.
- Maintain visible focus states.
- Respect prefers-reduced-motion.
- Ensure loading states are accessible.
- Do not rely only on colour to communicate status.
The following major features have already been implemented.
- Registration and login.
- JWT access and refresh token handling.
- User profile.
- User preferences and preferred genres.
- Admin role.
- Search by title, author and ISBN.
- Latest Releases.
- Popular Books.
- Genre discovery shelves.
- Category pages.
- View More / Fetch More.
- Dynamic discovery shelf rotation.
- Recently displayed book exclusion.
- Book detail pages.
- Shared book catalog cover metadata.
- Admin cover override.
- User cover reports.
- Admin review and approval.
- Admin dashboard.
- Currently Reading.
- Want to Read.
- Read.
- Reading progress.
- Completion.
- Remove from library.
- Library counts and status grouping.
- Star ratings.
- Written reviews.
- Edit and delete.
- Review summaries.
- Follow and unfollow.
- Followers and following.
- Activity feed.
- Reading and review activity.
- Rule-based recommendation engine.
- Genre affinity.
- Preferred genres.
- Author preference.
- Rating signals.
- Popularity and similarity signals.
- Cold-start handling.
- Follow notifications.
- Reading activity notifications.
- Review notifications.
- Unread counts.
- Read, read-all, and delete.
- Black and golden-yellow theme.
- Responsive discovery grids.
- Icon-based navigation.
- Premium landing page.
- CSS-only cinematic book loader.
- Book card hover effects.
- Animated reading progress.
- Empty bookshelf states.
- Reduced-motion support.
Do not recreate existing features without inspecting their current implementation.
Repository location on the original developer's machine:

C:\Users\Abin368\OneDrive\Desktop\libris

GitHub repository:

[GitHub - Abin368/libris](https://github.com/Abin368/libris.git "https://github.com/abin368/libris.git")

Primary branch:

main

These are project references, not credentials.
Docker Compose currently manages local PostgreSQL and RabbitMQ.

PostgreSQL:
- Container: libris-postgres
- Image: PostgreSQL 17.6 Alpine
- Host port: 5435
- Database host: 127.0.0.1
RabbitMQ:
- Container: libris-rabbitmq
- Host port: 5672
- Management UI: 15672
- Image: RabbitMQ 4 Management Alpine
Do not assume the containers are running.

Check their status before attempting to use them.

Do not stop, remove, recreate, or reset existing containers or volumes without approval.

Do not modify the host PostgreSQL instance.
Environment files are ignored by Git and contain sensitive configuration.

Expected configuration includes:
- Database connection URLs for individual services.
- Auth signing/private-key configuration.
- Public-key verification configuration.
- JWT issuer and audience.
- Refresh cookie settings.
- Gateway upstream service URLs.
- Frontend gateway origin.
- Google Books API key.
- RabbitMQ connection URL.
- Service ports.
- CORS and trusted-origin configuration.
- Environment-specific security settings.
Important:
1. Do not ask the project owner to send secret values in a normal chat.
2. Do not commit .env files.
3. Do not print secrets in terminal logs.
4. Do not modify actual .env files without explicit approval.
5. Do not invent production secrets.
6. Use .env.example with placeholder values for documentation.
7. Keep local and production configurations separate.
8. Obtain credentials through an approved secure sharing mechanism.
The exact variable names must be discovered from each service's environment validation schema and existing documentation. Do not guess them.

The project owner will provide authorised environment access separately.
Before implementing a task:
1. Understand the requested behaviour.
2. Inspect the existing code.
3. Identify the owning service and relevant frontend components.
4. Trace existing API and database flows.
5. Check whether similar functionality already exists.
6. Identify the tests that cover the affected area.
7. Plan the implementation before making broad changes.
During implementation:
- Follow the existing architecture.
- Reuse established patterns.
- Keep changes scoped to the requested feature.
- Add tests for new behaviour.
- Preserve existing functionality.
- Handle errors and edge cases.
- Avoid unnecessary dependencies.
- Avoid unrelated refactoring.
After implementation:
1. Run focused unit tests.
2. Run relevant service tests.
3. Run lint.
4. Run type checking where configured.
5. Run production builds for affected applications.
6. Verify API integration.
7. Browser-test visible functionality where applicable.
8. Report any unverified behaviour honestly.
Never claim browser verification if only unit tests were run.
The project owner manages Git staging, commits, and pushes unless explicitly delegated.

Therefore:
- Do not commit automatically.
- Do not push automatically.
- Do not stage files automatically.
- Do not rewrite Git history.
- Do not force-push.
- Do not discard another developer's changes.
- Do not overwrite work from another branch or developer.
- Inspect Git status before beginning substantial changes.
- Coordinate shared-file changes with the project owner.
When multiple developers work simultaneously:
- Agree on the feature and owning files.
- Avoid editing the same files concurrently.
- Communicate API contract changes before implementation.
- Do not change database schemas independently.
- Share implementation reports and test results.
The project owner prefers complete, cohesive implementations rather than many tiny partial tasks.

When possible, implement a feature end-to-end across the relevant backend, gateway, frontend, and tests.

Do not add unrelated feature ideas to an active milestone.
Never independently:
- Delete or reset a database.
- Apply a destructive migration.
- Change real environment files.
- Rotate production secrets.
- Change authentication architecture.
- Remove security guards.
- Change JWT signing algorithms.
- Change database ownership boundaries.
- Replace messaging infrastructure.
- Add a new microservice.
- Change deployment architecture.
- Introduce paid infrastructure.
- Commit or push changes.
- Remove existing user data.
- Change existing administrator privileges.
If one of these actions appears necessary, explain the reason, impact, alternatives, and wait for approval.
The immediate goal is to make Libris production-ready and launch an initial public beta using suitable free hosting where practical.

AWS is a later phase.

Do not prematurely introduce AWS infrastructure, paid services, Kubernetes, Terraform, or complex deployment systems.

Before the first public deployment, the project must be assessed for:
- Authentication and authorization security.
- HTTPS and secure cookie configuration.
- CORS and trusted origins.
- Database connection limits.
- Database backup and restore.
- RabbitMQ reliability.
- Outbox recovery.
- Health checks.
- Logging and monitoring.
- Environment separation.
- Service startup and restart behaviour.
- Provider quotas and free-tier limitations.
Free hosting must not compromise the established architecture or security.

AWS migration can happen when the application requires more control, reliability, or capacity.
At the end of every substantial task, provide:
1. What was implemented.
2. Why the chosen implementation fits the architecture.
3. Files and services changed.
4. APIs added or changed.
5. Database changes, if any.
6. Environment changes, if any.
7. Security considerations.
8. Tests executed and their results.
9. Lint, typecheck, and build results.
10. Browser or integration verification.
11. Known limitations.
12. Any approvals required before proceeding.
Distinguish clearly between:
- Implemented.
- Unit-tested.
- Integration-tested.
- Browser-verified.
- Not yet verified.
Do not hide failures or claim completion prematurely.
Before writing code, perform a read-only repository walkthrough.

Understand:
1. The monorepo structure.
2. All backend services.
3. The frontend application.
4. The API Gateway routing.
5. Authentication and JWT verification.
6. Database ownership and Prisma schemas.
7. RabbitMQ event flows.
8. Existing frontend data-fetching patterns.
9. Environment validation.
10. Existing tests and development commands.
Prepare an architecture summary showing:
- How a user logs in.
- How a frontend request reaches a backend service.
- How a book is searched and imported.
- How a book is added to a personal library.
- How reading progress creates events.
- How social activities are generated.
- How notifications are created.
- How recommendations are calculated.
Do not modify any code during this initial walkthrough.

Do not apply migrations, change environments, restart infrastructure, or run destructive commands.

Present the findings to the project owner and identify any unclear or undocumented areas.

Only begin implementation after the initial walkthrough is reviewed.
Libris is an existing product with an established architecture, not a blank project.

Your responsibility is to understand the current implementation, respect architectural boundaries, improve the product without breaking existing functionality, and collaborate with the project owner.

Prefer maintainable solutions over shortcuts.

Preserve existing data.

Protect security.

Test your work.

Communicate before making architectural changes.

Build Libris as a reliable product, not just a collection of working screens.