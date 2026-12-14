import 'dart:convert';
import 'package:http/browser_client.dart';
import 'package:http/http.dart';
import 'transport_response.dart';

/// The browser manages HttpOnly cookies; tokens are never persisted in storage.
class Transport {
  final BrowserClient _client = BrowserClient()..withCredentials = true;
  Future<TransportResponse> send(
    String method,
    Uri uri, {
    String? token,
    Object? body,
  }) async {
    final request = Request(method, uri)..followRedirects = false;
    request.headers['accept'] = 'application/json';
    if (token != null) request.headers['authorization'] = 'Bearer $token';
    if (body != null) {
      request.headers['content-type'] = 'application/json';
      request.body = jsonEncode(body);
    }
    final response = await Response.fromStream(await _client.send(request));
    return TransportResponse(response.statusCode, response.body);
  }

  // HttpOnly refresh cookies are cleared by the backend logout response.
  void clear() {}
  void close() => _client.close();
}
