import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:libris_mobile/src/gateway.dart';

void main() {
  test(
    'authenticated review contract, refresh, rating-only edit and 204 delete',
    () async {
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      final gateway = Gateway(Uri.parse('http://127.0.0.1:${server.port}'));
      addTearDown(() async {
        gateway.close();
        await server.close(force: true);
      });
      final requests = <String>[];
      server.listen((req) async {
        final path = '${req.method} ${req.uri}';
        requests.add(path);
        final body = await utf8.decoder.bind(req).join();
        final res = req.response;
        res.headers.contentType = ContentType.json;
        if (path == 'POST /api/auth/login') {
          res.write(jsonEncode({'accessToken': 'initial'}));
        } else if (path == 'POST /api/auth/refresh') {
          res.write(jsonEncode({'accessToken': 'renewed'}));
        } else if (req.headers.value('authorization') == 'Bearer initial') {
          res.statusCode = 401;
        } else {
          expect(req.headers.value('authorization'), 'Bearer renewed');
          switch (path) {
            case 'POST /api/books/import/google-books/vol':
              res.write(
                jsonEncode({
                  'book': {'id': 'book'},
                }),
              );
            case 'GET /api/reviews/me?bookId=book':
              res.write('null');
            case 'GET /api/reviews/books/book?limit=10&offset=10':
              res.write(
                jsonEncode({
                  'averageRating': 4,
                  'ratingCount': 12,
                  'reviewCount': 11,
                  'items': [
                    {'id': 'r', 'rating': 4, 'reviewText': 'Good'},
                  ],
                }),
              );
            case 'POST /api/reviews':
              expect(jsonDecode(body), {
                'bookId': 'book',
                'rating': 4,
                'reviewText': 'Good',
              });
              res.statusCode = 201;
            case 'PATCH /api/reviews/r':
              expect(jsonDecode(body), {'rating': 5, 'reviewText': null});
            case 'DELETE /api/reviews/r':
              res.statusCode = 204;
            default:
              res.statusCode = 404;
          }
        }
        await res.close();
      });
      await expectLater(gateway.resolveBook('vol'), throwsA(isA<ApiFailure>()));
      expect(requests, isEmpty);
      await gateway.login('reader@example.com', 'test');
      final id = await gateway.resolveBook('vol');
      expect(await gateway.myReview(id), isNull);
      await gateway.saveReview(id, 4, 'Good');
      final page = await gateway.reviews(id, offset: 10);
      expect(page.average, 4.0);
      expect(page.items.single.text, 'Good');
      await gateway.saveReview(id, 5, null, reviewId: 'r');
      await gateway.deleteReview('r');
      expect(requests.where((r) => r.endsWith('/refresh')), hasLength(1));
      expect(requests, hasLength(9));
    },
  );
}
