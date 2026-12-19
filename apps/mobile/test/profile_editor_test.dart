import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:libris_mobile/src/gateway.dart';
import 'package:libris_mobile/src/profile_page.dart';
import 'package:libris_mobile/src/user_profile.dart';

class ProfileGateway extends Gateway {
  ProfileGateway() : super(Uri.parse('https://example.com'));
  @override
  bool get signedIn => true;
  bool failLoad = false;
  bool failSave = false;
  int writes = 0;
  UserProfile profile = const UserProfile(
    displayName: 'Alex',
    bio: 'Old bio',
    avatarUrl: 'https://example.com/a.png',
    preferredGenres: ['history'],
  );

  @override
  Future<UserProfile> myProfile() async {
    if (failLoad) throw const ApiFailure(503);
    return profile;
  }

  @override
  Future<UserProfile> updateProfile(
    UserProfile original,
    UserProfile edited,
  ) async {
    writes++;
    if (failSave) throw const ApiFailure(503);
    return profile = edited;
  }
}

Future<void> press(WidgetTester tester, String label) async {
  await tester.pumpAndSettle();
  final target = find.text(label);
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'profile loads editable fields, validates and saves after retry',
    (tester) async {
      final gateway = ProfileGateway()..failLoad = true;
      addTearDown(gateway.close);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(body: ProfilePage(gateway: gateway)),
        ),
      );
      expect(
        tester.getTopLeft(find.text('My Shelf')).dy,
        lessThan(tester.getTopLeft(find.text('Update profile')).dy),
      );
      await press(tester, 'Update profile');
      gateway.failLoad = false;
      await press(tester, 'Try again');
      expect(find.text('Alex'), findsOneWidget);
      expect(find.text('Old bio'), findsOneWidget);
      expect(find.text('https://example.com/a.png'), findsOneWidget);
      expect(find.byType(FilterChip), findsNWidgets(12));
      final fields = find.byType(TextFormField);
      await tester.enterText(fields.first, ' ');
      await tester.enterText(fields.last, 'file:///invalid.png');
      await press(tester, 'Save changes');
      expect(find.text('Enter a display name.'), findsOneWidget);
      expect(find.textContaining('valid http'), findsOneWidget);
      expect(gateway.writes, 0);
      await tester.enterText(fields.first, ' Sam ');
      await tester.enterText(fields.at(1), '');
      await tester.enterText(fields.last, '');
      await press(tester, 'History');
      await press(tester, 'Science fiction');
      gateway.failSave = true;
      await press(tester, 'Save changes');
      expect(find.textContaining('Could not save'), findsOneWidget);
      expect(find.text(' Sam '), findsOneWidget);
      gateway.failSave = false;
      await press(tester, 'Save changes');
      expect(find.text('Sam'), findsOneWidget);
      expect(gateway.profile.bio, isNull);
      expect(gateway.profile.avatarUrl, isNull);
      expect(gateway.profile.preferredGenres, ['science-fiction']);
      await press(tester, 'Update profile');
      await tester.enterText(fields.first, 'Discard');
      await press(tester, 'Cancel');
      expect(find.text('My Shelf'), findsOneWidget);
      expect(gateway.writes, 2);
      expect(gateway.profile.displayName, 'Sam');
    },
  );
}
