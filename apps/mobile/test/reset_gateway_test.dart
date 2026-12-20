import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:libris_mobile/src/gateway.dart';

void main() {
  test(
    'reset uses public Gateway routes and preserves password whitespace',
    () async {
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      final gateway = Gateway(Uri.parse('http://127.0.0.1:${server.port}'));
      addTearDown(() async {
        gateway.close();
        await server.close(force: true);
      });
      final calls = <String>[];
      const password = ' test passphrase ';
      server.listen((req) async {
        expect(req.method, 'POST');
        expect(req.headers.value('authorization'), isNull);
        final data = jsonDecode(await utf8.decoder.bind(req).join());
        final action = req.uri.pathSegments.last;
        expect(req.uri.toString(), '/api/auth/password-reset/$action');
        calls.add(action);
        final res = req.response;
        res.headers.contentType = ContentType.json;
        switch (action) {
          case 'request':
          case 'resend':
            expect(
              data,
              action == 'request'
                  ? {'email': 'reader@example.com'}
                  : {'challengeId': 'challenge'},
            );
            res.write(
              jsonEncode({
                'challengeId': 'challenge',
                'resendAvailableIn': 30,
                'expiresIn': 300,
              }),
            );
          case 'verify':
            expect(data, {'challengeId': 'challenge', 'otp': '012345'});
            res.write(
              jsonEncode({
                'resetToken': 'test-only-reset-token',
                'expiresIn': 300,
              }),
            );
          case 'complete':
            expect(data, {
              'resetToken': 'test-only-reset-token',
              'password': password,
              'confirmPassword': password,
            });
            res.write(jsonEncode({'message': 'Updated'}));
          default:
            res.statusCode = 404;
        }
        await res.close();
      });
      final first = await gateway.requestPasswordReset(' Reader@Example.com ');
      expect(first.resendSeconds, 30);
      final next = await gateway.resendPasswordReset(first.id);
      final token = await gateway.verifyPasswordReset(next.id, '012345');
      await gateway.completePasswordReset(token, password, password);
      expect(calls, ['request', 'resend', 'verify', 'complete']);
      expect(gateway.signedIn, isFalse);
    },
  );
}
