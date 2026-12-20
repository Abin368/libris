import 'dart:convert';
import 'transport_native.dart'
    if (dart.library.js_interop) 'transport_web.dart';
import 'package:flutter/foundation.dart';
import 'review.dart';
import 'user_profile.dart';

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
    try {
      return await _discoverOnce();
    } on ApiFailure catch (failure) {
      if (failure.status != 504) rethrow;
      // Catalog can finish populating its shelf cache after Gateway times out.
      // Retry this read once, leaving rate limits and writes untouched.
      await Future<void>.delayed(const Duration(seconds: 1));
      return _discoverOnce();
    }
  }

  Future<List<Book>> _discoverOnce() async {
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

  Future<EmailChallenge> requestPasswordReset(String email) => _emailChallenge(
    '/api/auth/password-reset/request',
    {'email': email.trim().toLowerCase()},
  );

  Future<EmailChallenge> resendPasswordReset(String challengeId) =>
      _emailChallenge('/api/auth/password-reset/resend', {
        'challengeId': challengeId,
      });

  Future<EmailChallenge> _emailChallenge(
    String path,
    Map<String, String> body,
  ) async {
    final data =
        await _request('POST', path, body: body) as Map<String, dynamic>;
    return EmailChallenge(
      data['challengeId'] as String,
      data['resendAvailableIn'] as int,
    );
  }

  Future<String> verifyPasswordReset(String challengeId, String otp) async {
    final data =
        await _request(
              'POST',
              '/api/auth/password-reset/verify',
              body: {'challengeId': challengeId, 'otp': otp},
            )
            as Map<String, dynamic>;
    return data['resetToken'] as String;
  }

  Future<void> completePasswordReset(
    String token,
    String password,
    String confirmation,
  ) async {
    await _request(
      'POST',
      '/api/auth/password-reset/complete',
      body: {
        'resetToken': token,
        'password': password,
        'confirmPassword': confirmation,
      },
    );
  }

  Future<void> login(String email, String password) async {
    final data = await _request(
      'POST',
      '/api/auth/login',
      body: {'email': email.trim(), 'password': password},
    );
    _acceptSession(data);
  }

  Future<EmailChallenge> register(String email, String password) =>
      _emailChallenge('/api/auth/register', {
        'email': email.trim().toLowerCase(),
        'password': password,
      });

  Future<EmailChallenge> resendRegistration(String id) =>
      _emailChallenge('/api/auth/register/resend', {'challengeId': id});

  Future<void> verifyRegistration(String id, String otp) async {
    final data = await _request(
      'POST',
      '/api/auth/register/verify',
      body: {'challengeId': id, 'otp': otp},
    );
    _acceptSession(data);
  }

  void _acceptSession(Object? data) {
    final token = (data as Map<String, dynamic>)['accessToken'] as String;
    if (token.isEmpty) throw const ApiFailure(401);
    _session++;
    _token = token;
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

  Future<UserProfile> myProfile() async {
    final data = await _authenticated('GET', '/api/users/me');
    return UserProfile.fromJson(data as Map<String, dynamic>);
  }

  Future<UserProfile> updateProfile(
    UserProfile original,
    UserProfile edited,
  ) async {
    final changes = edited.changesFrom(original);
    if (changes.isEmpty) return original;
    final data = await _authenticated('PATCH', '/api/users/me', body: changes);
    return UserProfile.fromJson(data as Map<String, dynamic>);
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

  // The Gateway lists entries by page and addresses individual entries by
  // library ID, which is distinct from the catalog book ID.
  Future<LibraryEntry?> libraryEntry(String bookId) async {
    final session = _session;
    var offset = 0;
    while (true) {
      final page =
          await _authenticated('GET', '/api/library?limit=100&offset=$offset')
              as Map<String, dynamic>;
      if (session != _session) throw const ApiFailure(401);
      final items = (page['items'] as List).cast<Map<String, dynamic>>();
      for (final item in items) {
        if (item['bookId'] == bookId) {
          return LibraryEntry(item['id'] as String, item['status'] == 'READ');
        }
      }
      offset += items.length;
      if (offset >= (page['total'] as int)) return null;
      if (items.isEmpty) throw const ApiFailure(502);
    }
  }

  Future<ShelfPage> readBooks({int offset = 0}) async {
    final page =
        await _authenticated(
              'GET',
              '/api/library?status=READ&limit=20&offset=$offset',
            )
            as Map<String, dynamic>;
    final entries = (page['items'] as List)
        .map(
          (item) =>
              (entryId: item['id'] as String, bookId: item['bookId'] as String),
        )
        .toList();
    return (entries: entries, total: page['total'] as int);
  }

  Future<void> removeFromShelf(String entryId) async {
    await _authenticated(
      'DELETE',
      '/api/library/${Uri.encodeComponent(entryId)}',
    );
  }

  Future<Book> storedBook(String id) async {
    final data = await _authenticated(
      'GET',
      '/api/books/${Uri.encodeComponent(id)}',
    );
    return Book.fromJson(data as Map<String, dynamic>);
  }

  Future<void> markAsRead(String bookId, LibraryEntry? entry) async {
    if (entry?.read == true) return;
    final result = await _authenticated(
      entry == null ? 'POST' : 'PATCH',
      entry == null
          ? '/api/library'
          : '/api/library/${Uri.encodeComponent(entry.id)}/status',
      body: {if (entry == null) 'bookId': bookId, 'status': 'READ'},
    );
    if (result is! Map ||
        result['bookId'] != bookId ||
        result['status'] != 'READ') {
      throw const ApiFailure(502);
    }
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

typedef ShelfEntry = ({String entryId, String bookId});
typedef ShelfPage = ({List<ShelfEntry> entries, int total});

class LibraryEntry {
  const LibraryEntry(this.id, this.read);
  final String id;
  final bool read;
}

class EmailChallenge {
  const EmailChallenge(this.id, this.resendSeconds);
  final String id;
  final int resendSeconds;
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
