import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:libris_mobile/src/gateway.dart';

void main() {
  test(
    'completed books use the authenticated READ filter and stored catalog ID',
    () async {
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      final gateway = Gateway(Uri.parse('http://127.0.0.1:${server.port}'));
      addTearDown(() async {
        gateway.close();
        await server.close(force: true);
      });
      final deleted = <String>[];
      server.listen((req) async {
        await req.drain<void>();
        final res = req.response;
        res.headers.contentType = ContentType.json;
        if (req.uri.path == '/api/auth/login') {
          res.write(jsonEncode({'accessToken': 'test'}));
        } else {
          expect(req.headers.value('authorization'), 'Bearer test');
          if (req.method == 'DELETE') {
            deleted.add(req.uri.path);
            res.statusCode = 204;
          } else if (req.uri.path == '/api/library') {
            expect(req.method, 'GET');
            expect(req.uri.queryParameters, {
              'status': 'READ',
              'limit': '20',
              'offset': '20',
            });
            res.write(
              jsonEncode({
                'total': 21,
                'items': [
                  {'id': 'entry', 'bookId': 'catalog', 'status': 'READ'},
                ],
              }),
            );
          } else {
            expect(req.uri.path, '/api/books/catalog');
            expect(req.method, 'GET');
            res.write(
              jsonEncode({
                'providerVolumeId': 'volume',
                'title': 'Dune',
                'authors': ['Herbert'],
              }),
            );
          }
        }
        await res.close();
      });
      await gateway.login('reader@example.com', 'test');
      final page = await gateway.readBooks(offset: 20);
      expect(page.total, 21);
      final entry = page.entries.single;
      expect((await gateway.storedBook(entry.bookId)).title, 'Dune');
      await gateway.removeFromShelf(entry.entryId);
      expect(deleted, ['/api/library/entry']);
    },
  );
  test(
    'authenticated completion creates or patches by entry ID and skips read books',
    () async {
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      final gateway = Gateway(Uri.parse('http://127.0.0.1:${server.port}'));
      addTearDown(() async {
        gateway.close();
        await server.close(force: true);
      });
      final writes = <String>[];
      server.listen((req) async {
        final res = req.response;
        res.headers.contentType = ContentType.json;
        final body = await utf8.decoder.bind(req).join();
        if (req.uri.path == '/api/auth/login') {
          res.write(jsonEncode({'accessToken': 'test'}));
        } else {
          expect(req.headers.value('authorization'), 'Bearer test');
          if (req.method == 'GET') {
            expect(req.uri.path, '/api/library');
            expect(req.uri.queryParameters['limit'], '100');
            final first = req.uri.queryParameters['offset'] == '0';
            res.write(
              jsonEncode({
                'total': 2,
                'items': [
                  if (first)
                    {'bookId': 'done', 'id': 'a', 'status': 'READ'}
                  else
                    {
                      'bookId': 'existing',
                      'id': 'b',
                      'status': 'CURRENTLY_READING',
                    },
                ],
              }),
            );
          } else {
            writes.add('${req.method} ${req.uri}');
            final create = req.method == 'POST';
            expect(jsonDecode(body), {
              if (create) 'bookId': 'new',
              'status': 'READ',
            });
            res.write(
              jsonEncode({
                'bookId': create ? 'new' : 'existing',
                'status': 'READ',
              }),
            );
          }
        }
        await res.close();
      });
      await expectLater(
        gateway.markAsRead('new', null),
        throwsA(isA<ApiFailure>()),
      );
      await gateway.login('reader@example.com', 'test');
      for (final id in ['new', 'existing', 'done']) {
        await gateway.markAsRead(id, await gateway.libraryEntry(id));
      }
      expect(writes, ['POST /api/library', 'PATCH /api/library/b/status']);
    },
  );
}
