import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:libris_mobile/src/gateway.dart';
import 'package:libris_mobile/src/profile_page.dart';

class RegistrationGateway extends Gateway {
  RegistrationGateway() : super(Uri.parse('https://example.com'));
  bool verified = false;
  @override
  bool get signedIn => verified;
  @override
  Future<EmailChallenge> register(String email, String password) async =>
      const EmailChallenge('first', 2);
  @override
  Future<EmailChallenge> resendRegistration(String id) async {
    expect(id, 'first');
    return const EmailChallenge('second', 2);
  }

  @override
  Future<void> verifyRegistration(String id, String otp) async {
    expect(id, 'second');
    if (otp != '012345') throw const ApiFailure(400);
    verified = true;
  }
}

void main() {
  testWidgets(
    'registration validates details and signs in only after verification',
    (tester) async {
      final gateway = RegistrationGateway();
      addTearDown(gateway.close);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(body: ProfilePage(gateway: gateway)),
        ),
      );
      Future<void> press(String label) async {
        final button = find.text(label);
        await tester.ensureVisible(button);
        await tester.pumpAndSettle();
        await tester.tap(button);
        await tester.pumpAndSettle();
      }

      await press('Create account');
      final fields = find.byType(TextField);
      await tester.enterText(fields.first, 'Reader@example.com');
      await press('Send code');
      expect(find.textContaining('Use 12'), findsOneWidget);
      await tester.enterText(fields.at(1), 'testing account');
      await press('Send code');
      expect(find.text('Passwords do not match.'), findsOneWidget);
      await tester.enterText(fields.last, 'testing account');
      await press('Send code');
      expect(find.textContaining('Resend code in'), findsOneWidget);
      await tester.pump(const Duration(seconds: 3));
      await press('Resend code');
      await tester.enterText(fields, '999999');
      await press('Verify and sign in');
      expect(gateway.signedIn, isFalse);
      expect(find.textContaining('Code invalid'), findsOneWidget);
      await tester.enterText(fields, '012345');
      await press('Verify and sign in');
      expect(find.text('My Shelf'), findsOneWidget);
      expect(find.textContaining('reader@example.com'), findsOneWidget);
    },
  );
}
