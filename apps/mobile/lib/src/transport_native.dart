import 'dart:convert';
import 'dart:io';
import 'transport_response.dart';

class Transport {
  final HttpClient _client = HttpClient()
    ..connectionTimeout = const Duration(seconds: 15);
  Cookie? _cookie;
  Future<TransportResponse> send(
    String method,
    Uri uri, {
    String? token,
    Object? body,
  }) async {
    final req = await _client.openUrl(method, uri);
    req.followRedirects = false;
    req.headers.set('accept', 'application/json');
    if (token != null) req.headers.set('authorization', 'Bearer $token');
    final cookie = _cookie;
    if (uri.path.startsWith('/api/auth/') &&
        cookie != null &&
        (!cookie.secure || uri.scheme == 'https')) {
      req.cookies.add(cookie);
    }
    if (body != null) {
      req.headers.contentType = ContentType.json;
      req.write(jsonEncode(body));
    }
    final res = await req.close();
    if (uri.path.startsWith('/api/auth/')) {
      for (final cookie in res.cookies) {
        if (cookie.name == 'refresh_token') {
          _cookie = cookie.maxAge == 0 ? null : cookie;
        }
      }
    }
    return TransportResponse(
      res.statusCode,
      await utf8.decoder.bind(res).join(),
    );
  }

  void clear() => _cookie = null;
  void close() => _client.close(force: true);
}
