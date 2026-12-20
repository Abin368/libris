import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:libris_mobile/src/gateway.dart';

void main() {
  test(
    'registration uses explicit public routes and accepts only verified sessions',
    () async {
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      final gateway = Gateway(Uri.parse('http://127.0.0.1:${server.port}'));
      addTearDown(() async {
        gateway.close();
        await server.close(force: true);
      });
      const password = ' test registration ';
      final requests = <Object>[];
      server.listen((req) async {
        requests.add([
          req.method,
          req.uri.path,
          jsonDecode(await utf8.decoder.bind(req).join()),
        ]);
        req.response.write(
          jsonEncode(
            requests.length == 3
                ? {'accessToken': 'fixture'}
                : {
                    'challengeId': 'id${requests.length}',
                    'resendAvailableIn': 3,
                  },
          ),
        );
        await req.response.close();
      });
      final first = await gateway.register(' Reader@example.com ', password);
      final next = await gateway.resendRegistration(first.id);
      expect(gateway.signedIn, isFalse);
      await gateway.verifyRegistration(next.id, '012345');
      expect(gateway.signedIn, isTrue);
      expect(requests, [
        [
          'POST',
          '/api/auth/register',
          {'email': 'reader@example.com', 'password': password},
        ],
        [
          'POST',
          '/api/auth/register/resend',
          {'challengeId': 'id1'},
        ],
        [
          'POST',
          '/api/auth/register/verify',
          {'challengeId': 'id2', 'otp': '012345'},
        ],
      ]);
    },
  );
}
