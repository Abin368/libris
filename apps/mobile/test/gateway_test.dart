import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:libris_mobile/src/gateway.dart';

void main() {
  test(
    'login, protected search, refresh cookie rotation and logout use Gateway',
    () async {
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      final gateway = Gateway(Uri.parse('http://127.0.0.1:${server.port}'));
      addTearDown(() async {
        gateway.close();
        await server.close(force: true);
      });
      final paths = <String>[];
      var searchCount = 0;
      server.listen((req) async {
        paths.add(req.uri.path);
        req.response.headers.contentType = ContentType.json;
        switch (req.uri.path) {
          case '/api/auth/login':
            final body = jsonDecode(await utf8.decoder.bind(req).join()) as Map;
            expect(body['email'], 'reader@example.com');
            req.response.cookies.add(
              Cookie('refresh_token', 'first')..httpOnly = true,
            );
            req.response.write(jsonEncode({'accessToken': 'expired'}));
          case '/api/books/search':
            expect(req.uri.queryParameters['q'], 'Dune & books');
            expect(req.cookies, isEmpty);
            searchCount++;
            if (searchCount == 1) {
              req.response.statusCode = 401;
            } else {
              expect(req.headers.value('authorization'), 'Bearer renewed');
              req.response.write(
                jsonEncode({
                  'books': [
                    {
                      'title': 'Dune',
                      'authors': ['Frank Herbert'],
                    },
                  ],
                }),
              );
            }
          case '/api/auth/refresh':
            expect(req.cookies.single.value, 'first');
            req.response.cookies.add(
              Cookie('refresh_token', 'rotated')..httpOnly = true,
            );
            req.response.write(jsonEncode({'accessToken': 'renewed'}));
          case '/api/auth/logout':
            expect(req.cookies.single.value, 'rotated');
            req.response.statusCode = 204;
        }
        await req.response.close();
      });
      await gateway.login(' reader@example.com ', 'password');
      final books = await gateway.search('Dune & books');
      expect(books.single.title, 'Dune');
      await gateway.logout();
      expect(paths, [
        '/api/auth/login',
        '/api/books/search',
        '/api/auth/refresh',
        '/api/books/search',
        '/api/auth/logout',
      ]);
    },
  );
}
