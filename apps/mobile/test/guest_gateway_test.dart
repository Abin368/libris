import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:libris_mobile/src/gateway.dart';

void main() {
  test(
    'guest discovery and search use explicit routes without tokens or refresh',
    () async {
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      final gateway = Gateway(Uri.parse('http://127.0.0.1:${server.port}'));
      addTearDown(() async {
        gateway.close();
        await server.close(force: true);
      });
      final paths = <String>[];
      final book = {
        'providerVolumeId': 'dune',
        'title': 'Dune',
        'authors': ['Frank Herbert'],
        'coverImageUrl': 'https://example.com/cover.jpg',
        'description': null,
      };
      server.listen((request) async {
        paths.add(request.uri.path);
        expect(request.headers.value('authorization'), isNull);
        expect(request.cookies, isEmpty);
        request.response.headers.contentType = ContentType.json;
        if (request.uri.path.endsWith('discovery')) {
          request.response.write(
            jsonEncode({
              'sections': [
                {
                  'status': 'ok',
                  'books': [book],
                },
                {
                  'status': 'ok',
                  'books': [book],
                },
              ],
            }),
          );
        } else {
          expect(request.uri.queryParameters['q'], 'Dune & books');
          expect(request.uri.queryParameters['startIndex'], '40');
          request.response.write(
            jsonEncode({
              'books': [book],
              'totalItems': 41,
            }),
          );
        }
        await request.response.close();
      });
      final books = await gateway.discover();
      expect(books, hasLength(1));
      expect(books.single.coverUrl, 'https://example.com/cover.jpg');
      final page = await gateway.browseSearch(' Dune & books ', offset: 40);
      expect(page.total, 41);
      expect(paths, ['/api/books/guest/discovery', '/api/books/guest/search']);
    },
  );
}
