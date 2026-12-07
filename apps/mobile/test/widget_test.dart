import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:libris_mobile/src/app.dart';
import 'package:libris_mobile/src/gateway.dart';

void main() {
  testWidgets('validates empty credentials without network requests', (
    tester,
  ) async {
    await tester.pumpWidget(
      LibrisApp(gateway: Gateway(Uri.parse('https://example.com'))),
    );
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pumpAndSettle();
    expect(find.text('Enter your email and password.'), findsOneWidget);
  });
  test('rejects credentials and paths in gateway origin', () {
    expect(
      () => Gateway(Uri.parse('https://user:secret@example.com')),
      throwsArgumentError,
    );
    expect(
      () => Gateway(Uri.parse('https://example.com/api')),
      throwsArgumentError,
    );
  });
}
