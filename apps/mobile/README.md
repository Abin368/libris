# Libris mobile

Flutter Android/iOS client using the existing API Gateway. No pnpm package or backend changes.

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
- Existing-account login, authenticated book search and logout through /api routes.
- In-memory access token and refresh cookie, serialized refresh and a single retry after 401.
- No credentials written to disk. Restarting the app requires login.
- No direct Google Books, database or service access.

Persistent secure sessions, registration, library management, cover rendering, pagination, push notifications and app-store branding/signing are future work. The current search shows the first 20 results. com.libris.libris_mobile is a provisional application identifier; confirm ownership before distribution.

## Layout

- lib/main.dart: configuration and entry point.
- lib/src/app.dart: application theme and login/search screen.
- lib/src/gateway.dart: native HTTP client and response models.
- test/: widget validation and Gateway contract tests.

HTTP errors never display server response bodies or credentials. Backend authorization remains authoritative. Local contract tests do not establish live backend integration or device verification.

Validation on this machine: flutter analyze passed; three tests passed. Android APK build could not run because no Android SDK was detected. No emulator/device or live backend verification was performed. Generated Android release configuration currently uses debug signing; configure production signing before distribution.
