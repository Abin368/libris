# Libris mobile

Flutter Android/iOS client using the existing API Gateway. Guest discovery and search use explicit read-only catalog routes.

## Toolchain

Created with Flutter 3.44.3 / Dart 3.12.2. Run Flutter commands from apps/mobile.

```powershell
flutter pub get
flutter run --dart-define=GATEWAY_ORIGIN=http://10.0.2.2:3000
flutter analyze
flutter test
flutter build apk --release --dart-define=GATEWAY_ORIGIN=https://your-gateway.example
```

The default origin targets the host from the Android emulator. For a physical device use an accessible HTTPS Gateway. For an iOS simulator configure the appropriate host origin; iOS builds require macOS/Xcode. No backend or infrastructure is automatically started.

GATEWAY_ORIGIN must be an origin without /api, credentials, query or fragment. Release builds require HTTPS. Android cleartext access is enabled only in debug. Do not put tokens or secrets in dart-define.

## Scope

- Black/gold responsive Material UI with labelled controls and loading/error/empty states.
- Cover-grid discovery opens at launch, with Profile / Books / Search bottom navigation and no top tabs.
- Guest search supports pages of 40 books; tapping a cover opens its supplied book information.
- Login and logout appear only under Profile. Browse routes never trigger a sign-in redirect.
- Signed-in book details resolve the Google Books volume through the Gateway catalog import route without adding it to the library. Ratings (1–5 stars), optional reviews (up to 5,000 characters), editing, deletion and paginated written reviews require the Review Service. Guests see a sign-in prompt.
- **Profile → My Shelf** lists completed books. Select **Mark as read** to search by title, author or ISBN, select a book and confirm completion. Returning to the list refreshes it. Book details also support marking a book as read.
- **Remove from shelf** asks for confirmation before deleting the selected library entry, including progress and completion date. Ratings and reviews remain saved.
- **Profile → Update profile** edits display name, bio, avatar URL and preferred genres. Only changed fields are sent to the authenticated user endpoint.
- In-memory access token and refresh cookie, serialized refresh and a single retry after 401.
- No credentials written to disk. Restarting the app requires login.
- No direct Google Books, database or service access.

On Profile, choose **Create account** and enter an email and a 12 to 128 character password. The Gateway routes under /api/auth/register start registration, resend the code and verify it. Successful verification signs you in.

Choose **Forgot password?** to request a six-digit email code, verify it and set a new password through /api/auth/password-reset. Sign in again after resetting. Both forms follow the server resend cooldown. Email delivery depends on Auth service configuration. Development console delivery does not send mail to an inbox.

Persistent secure sessions, other library actions, push notifications and app-store branding/signing are future work. com.libris.libris_mobile is a provisional application identifier; confirm ownership before distribution.

## Layout

- lib/main.dart: configuration and entry point.
- lib/src/app.dart: theme and three-icon navigation.
- lib/src/catalog_page.dart and book_grid.dart: discovery, search, covers and book information.
- lib/src/profile_page.dart: sign-in and sign-out.
- lib/src/gateway.dart: native HTTP client and response models.
- test/: widget validation and Gateway contract tests.

HTTP errors never display server response bodies or credentials. Backend authorization remains authoritative. Local contract tests do not establish live backend integration or device verification.

Generated Android release configuration currently uses debug signing; configure production signing before distribution.

## Browser preview

From apps/mobile, build and serve the browser app:

```powershell
flutter pub get
flutter build web --debug
node tool/serve-web.mjs
```

Open http://localhost:3010 in Chrome. The local server binds to loopback and proxies only /api/* to the existing Gateway at 127.0.0.1:3000. Keep the backend running. The debug build allows local HTTP; release builds still require HTTPS.

Web defaults to the current page origin. Do not use the Android emulator GATEWAY_ORIGIN for web. BrowserClient includes credentials; the browser handles HttpOnly refresh cookies. Native clients retain their in-memory cookie handling. No real .env files or backend CORS policies are changed.

For production, serve the web build over HTTPS and configure a same-origin /api reverse proxy. tool/serve-web.mjs is for local development only. Rebuild after Dart changes. Web and Next.js on localhost share host-scoped auth cookies, so signing in or out in one may affect the other.

## Guest API and local Android development

GET /api/books/guest/discovery and GET /api/books/guest/search are explicit Gateway routes to the Catalog service. They reuse provider normalization, cover overrides, query validation and discovery caching. Browsing does not import books. Existing authenticated and admin routes stay protected.

The Gateway limits each guest endpoint to 30 requests per minute per client IP using the existing trusted-proxy policy. Counters and discovery caching are process-local; production replicas need a shared quota strategy. Catalog should remain private behind the Gateway. Google Books coverage and quotas still apply.

For a USB-connected Android device, run adb reverse tcp:3000 tcp:3000, then flutter run -d DEVICE_ID --dart-define=GATEWAY_ORIGIN=http://127.0.0.1:3000. Start Gateway, Catalog and Auth with existing environment configuration; do not reset or seed databases. Missing backend/provider data is shown as a retryable error, never as fabricated book listings.
