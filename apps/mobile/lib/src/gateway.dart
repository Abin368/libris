import 'dart:convert';
import 'transport_native.dart'
    if (dart.library.js_interop) 'transport_web.dart';
import 'package:flutter/foundation.dart';
import 'review.dart';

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
  final Transport _transport = Transport();
  String? _token;
  int _session = 0;
  Future<void>? _refreshing;
  bool get signedIn => _token != null;

  Future<List<Book>> discover() async {
    final data =
        await _request('GET', '/api/books/guest/discovery')
            as Map<String, dynamic>;
    final sections = (data['sections'] as List).cast<Map<String, dynamic>>();
    if (sections.isNotEmpty &&
        sections.every((section) => section['status'] == 'unavailable')) {
      throw const ApiFailure(503);
    }
    final seen = <String>{};
    return sections
        .expand((section) => section['books'] as List)
        .map((item) => Book.fromJson(item as Map<String, dynamic>))
        .where((book) => seen.add(book.id))
        .toList();
  }

  Future<BookPage> browseSearch(String query, {int offset = 0}) async {
    final path = Uri(
      path: '/api/books/guest/search',
      queryParameters: {
        'q': query.trim(),
        'maxResults': '40',
        'startIndex': '$offset',
      },
    ).toString();
    final data = await _request('GET', path) as Map<String, dynamic>;
    return BookPage(
      (data['books'] as List)
          .map((item) => Book.fromJson(item as Map<String, dynamic>))
          .toList(),
      data['totalItems'] as int,
    );
  }

  Future<Object?> _request(String method, String path, {Object? body}) async {
    final response = await _transport
        .send(method, origin.resolve(path), token: _token, body: body)
        .timeout(const Duration(seconds: 20));
    if (response.status < 200 || response.status >= 300) {
      throw ApiFailure(response.status);
    }
    return response.body.isEmpty ? null : jsonDecode(response.body);
  }

  Future<void> login(String email, String password) async {
    final data = await _request(
      'POST',
      '/api/auth/login',
      body: {'email': email.trim(), 'password': password},
    );
    _session++;
    _token = (data as Map<String, dynamic>)['accessToken'] as String;
  }

  Future<void> _refresh() async {
    final session = _session;
    final data = await _request('POST', '/api/auth/refresh');
    if (session != _session) throw const ApiFailure(401);
    _token = (data as Map<String, dynamic>)['accessToken'] as String;
  }

  Future<List<Book>> search(String query) async {
    final path = Uri(
      path: '/api/books/search',
      queryParameters: {'q': query.trim(), 'maxResults': '20'},
    ).toString();
    final data = await _authenticated('GET', path);
    return ((data as Map<String, dynamic>)['books'] as List).map((item) {
      final book = item as Map<String, dynamic>;
      return Book(
        book['title'] as String,
        (book['authors'] as List).cast<String>(),
      );
    }).toList();
  }

  Future<Object?> _authenticated(
    String method,
    String path, {
    Object? body,
  }) async {
    final token = _token;
    final session = _session;
    if (token == null) throw const ApiFailure(401);
    try {
      return await _request(method, path, body: body);
    } on ApiFailure catch (e) {
      if (e.status != 401 || session != _session) rethrow;
      if (_token == token) {
        await (_refreshing ??= _refresh().whenComplete(
          () => _refreshing = null,
        ));
      }
      if (!signedIn || session != _session) rethrow;
      return _request(method, path, body: body);
    }
  }

  Future<String> resolveBook(String volumeId) async {
    if (!RegExp(r'^[A-Za-z0-9_-]{1,128}$').hasMatch(volumeId)) {
      throw const ApiFailure(400);
    }
    final data =
        await _authenticated('POST', '/api/books/import/google-books/$volumeId')
            as Map<String, dynamic>;
    return data['book']['id'] as String;
  }

  Future<Review?> myReview(String bookId) async {
    final data = await _authenticated(
      'GET',
      '/api/reviews/me?bookId=${Uri.encodeQueryComponent(bookId)}',
    );
    return data == null ? null : Review.fromJson(data as Map<String, dynamic>);
  }

  Future<ReviewPage> reviews(String bookId, {int offset = 0}) async {
    final data = await _authenticated(
      'GET',
      '/api/reviews/books/${Uri.encodeComponent(bookId)}?limit=10&offset=$offset',
    );
    return ReviewPage.fromJson(data as Map<String, dynamic>);
  }

  Future<void> saveReview(
    String bookId,
    int rating,
    String? text, {
    String? reviewId,
  }) async {
    await _authenticated(
      reviewId == null ? 'POST' : 'PATCH',
      reviewId == null
          ? '/api/reviews'
          : '/api/reviews/${Uri.encodeComponent(reviewId)}',
      body: {
        if (reviewId == null) 'bookId': bookId,
        'rating': rating,
        'reviewText': text,
      },
    );
  }

  Future<void> deleteReview(String reviewId) async {
    await _authenticated(
      'DELETE',
      '/api/reviews/${Uri.encodeComponent(reviewId)}',
    );
  }

  Future<void> logout() async {
    await _request('POST', '/api/auth/logout');
    _session++;
    _token = null;
    _transport.clear();
  }

  void close() => _transport.close();
}

class ApiFailure implements Exception {
  const ApiFailure(this.status);
  final int status;
}

class Book {
  const Book(
    this.title,
    this.authors, {
    this.id = '',
    this.coverUrl,
    this.description,
  });
  factory Book.fromJson(Map<String, dynamic> json) => Book(
    json['title'] as String,
    (json['authors'] as List).cast<String>(),
    id: json['providerVolumeId'] as String,
    coverUrl: json['coverImageUrl'] as String?,
    description: json['description'] as String?,
  );
  final String title;
  final List<String> authors;
  final String id;
  final String? coverUrl;
  final String? description;
}

class BookPage {
  const BookPage(this.books, this.total);
  final List<Book> books;
  final int total;
}
