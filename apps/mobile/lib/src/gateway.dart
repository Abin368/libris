import 'dart:convert';
import 'dart:io';
import 'package:flutter/foundation.dart';

class Gateway {
  Gateway(this.origin) {
    if (!['http', 'https'].contains(origin.scheme) ||
        origin.host.isEmpty ||
        origin.userInfo.isNotEmpty ||
        origin.hasQuery ||
        origin.hasFragment ||
        (origin.path != '' && origin.path != '/') ||
        (kReleaseMode && origin.scheme != 'https')) {
      throw ArgumentError(
        'Use a Gateway origin; HTTPS is required in release builds.',
      );
    }
  }
  final Uri origin;
  final HttpClient _client = HttpClient()
    ..connectionTimeout = const Duration(seconds: 15);
  String? _token;
  Cookie? _cookie;
  Future<void>? _refreshing;
  Future<Object?> _request(String method, String path, {Object? body}) async {
    return (() async {
      final req = await _client.openUrl(method, origin.resolve(path));
      req.followRedirects = false;
      req.headers.set('accept', 'application/json');
      if (_token != null) req.headers.set('authorization', 'Bearer $_token');
      final cookie = _cookie;
      if (path.startsWith('/api/auth/') &&
          cookie != null &&
          (!cookie.secure || origin.scheme == 'https')) {
        req.cookies.add(cookie);
      }
      if (body != null) {
        req.headers.contentType = ContentType.json;
        req.write(jsonEncode(body));
      }
      final res = await req.close();
      if (path.startsWith('/api/auth/')) {
        for (final cookie in res.cookies) {
          if (cookie.name == 'refresh_token') {
            _cookie = cookie.maxAge == 0 ? null : cookie;
          }
        }
      }
      final text = await utf8.decoder.bind(res).join();
      if (res.statusCode < 200 || res.statusCode >= 300) {
        throw ApiFailure(res.statusCode);
      }
      return text.isEmpty ? null : jsonDecode(text);
    })().timeout(const Duration(seconds: 20));
  }

  Future<void> login(String email, String password) async {
    final data = await _request(
      'POST',
      '/api/auth/login',
      body: {'email': email.trim(), 'password': password},
    );
    _token = (data as Map<String, dynamic>)['accessToken'] as String;
  }

  Future<void> _refresh() async {
    final data = await _request('POST', '/api/auth/refresh');
    _token = (data as Map<String, dynamic>)['accessToken'] as String;
  }

  Future<List<Book>> search(String query) async {
    final path = Uri(
      path: '/api/books/search',
      queryParameters: {'q': query.trim(), 'maxResults': '20'},
    ).toString();
    Object? data;
    try {
      data = await _request('GET', path);
    } on ApiFailure catch (e) {
      if (e.status != 401) rethrow;
      await (_refreshing ??= _refresh().whenComplete(() => _refreshing = null));
      data = await _request('GET', path);
    }
    return ((data as Map<String, dynamic>)['books'] as List).map((item) {
      final book = item as Map<String, dynamic>;
      return Book(
        book['title'] as String,
        (book['authors'] as List).cast<String>(),
      );
    }).toList();
  }

  Future<void> logout() async {
    await _request('POST', '/api/auth/logout');
    _token = null;
    _cookie = null;
  }

  void close() => _client.close(force: true);
}

class ApiFailure implements Exception {
  const ApiFailure(this.status);
  final int status;
}

class Book {
  const Book(this.title, this.authors);
  final String title;
  final List<String> authors;
}

