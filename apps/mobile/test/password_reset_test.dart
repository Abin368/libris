import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:libris_mobile/src/gateway.dart';
import 'package:libris_mobile/src/profile_page.dart';

class ResetGateway extends Gateway {
  ResetGateway() : super(Uri.parse('https://example.com'));
  int saves = 0;
  bool limited = false;
  @override
  Future<EmailChallenge> requestPasswordReset(String email) async {
    expect(email, 'reader@example.com');
    if (limited) throw const ApiFailure(429);
    return const EmailChallenge('first', 5);
  }

  @override
  Future<EmailChallenge> resendPasswordReset(String challengeId) async {
    expect(challengeId, 'first');
    return const EmailChallenge('next', 5);
  }

  @override
  Future<String> verifyPasswordReset(String challengeId, String otp) async {
    expect(challengeId, 'next');
    if (otp != '012345') throw const ApiFailure(400);
    return 'verified';
  }

  @override
  Future<void> completePasswordReset(
    String token,
    String password,
    String confirmation,
  ) async {
    expect(token, 'verified');
    expect(password, confirmation);
    saves++;
  }
}

void main() {
  testWidgets(
    'reset validates each step, resends, and returns to a blank password field',
    (tester) async {
      final gateway = ResetGateway()..limited = true;
      addTearDown(gateway.close);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(body: ProfilePage(gateway: gateway)),
        ),
      );
      final fields = find.byType(TextField);
      Future<void> press(String label) async {
        final button = label == 'Reset password'
            ? find.widgetWithText(FilledButton, label)
            : find.text(label);
        await tester.ensureVisible(button);
        await tester.pumpAndSettle();
        await tester.tap(button);
        await tester.pumpAndSettle();
      }

      await tester.enterText(fields.first, 'reader@example.com');
      await tester.enterText(fields.last, 'old');
      await press('Forgot password?');
      expect(find.text('reader@example.com'), findsOneWidget);
      await press('Send code');
      expect(find.textContaining('Too many attempts'), findsOneWidget);
      gateway.limited = false;
      await press('Send code');
      expect(find.textContaining('Resend code in'), findsOneWidget);
      await tester.enterText(fields, '12');
      await press('Verify code');
      expect(find.text('Enter the six-digit code.'), findsOneWidget);
      await tester.pump(const Duration(seconds: 6));
      await press('Resend code');
      expect(tester.widget<TextField>(fields).controller!.text, isEmpty);
      await tester.enterText(fields, '999999');
      await press('Verify code');
      expect(find.textContaining('invalid or expired'), findsOneWidget);
      await tester.enterText(fields, '012345');
      await press('Verify code');
      await tester.enterText(fields.first, 'short');
      await press('Reset password');
      expect(find.textContaining('Use 12'), findsOneWidget);
      await tester.enterText(fields.first, 'a long passphrase');
      await press('Reset password');
      expect(find.text('Passwords do not match.'), findsOneWidget);
      expect(gateway.saves, 0);
      await tester.enterText(fields.last, 'a long passphrase');
      await press('Reset password');
      expect(gateway.saves, 1);
      expect(find.text('Sign in'), findsOneWidget);
      expect(tester.widget<TextField>(fields.last).controller!.text, isEmpty);
      expect(gateway.signedIn, isFalse);
    },
  );
}
