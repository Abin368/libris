import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:libris_mobile/src/gateway.dart';

import 'package:libris_mobile/src/user_profile.dart';

void main() {
  test(
    'profile requests authenticate, omit unchanged fields and send explicit clears',
    () async {
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      final gateway = Gateway(Uri.parse('http://127.0.0.1:${server.port}'));
      addTearDown(() async {
        gateway.close();
        await server.close(force: true);
      });
      final calls = <String>[];
      server.listen((req) async {
        final body = await utf8.decoder.bind(req).join();
        final res = req.response;
        res.headers.contentType = ContentType.json;
        if (req.uri.path == '/api/auth/login') {
          res.write(jsonEncode({'accessToken': 'test'}));
        } else {
          expect(req.headers.value('authorization'), 'Bearer test');
          expect(req.uri.toString(), '/api/users/me');
          calls.add(req.method);
          final data = <String, Object?>{
            'id': 'user',
            'displayName': 'Alex',
            'bio': 'Old',
            'avatarUrl': 'https://example.com/a',
            'preferredGenres': ['history'],
          };
          if (req.method == 'PATCH') {
            final changes = jsonDecode(body) as Map<String, dynamic>;
            expect(changes, {
              'bio': null,
              'avatarUrl': null,
              'preferredGenres': [],
            });
            data.addAll(changes);
          }
          res.write(jsonEncode(data));
        }
        await res.close();
      });
      await expectLater(gateway.myProfile(), throwsA(isA<ApiFailure>()));
      await gateway.login('reader@example.com', 'test');
      final before = await gateway.myProfile();
      await gateway.updateProfile(before, before);
      final saved = await gateway.updateProfile(
        before,
        const UserProfile(displayName: 'Alex'),
      );
      expect(saved.bio, isNull);
      expect(calls, ['GET', 'PATCH']);
    },
  );
}
