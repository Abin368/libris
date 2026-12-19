import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:libris_mobile/src/app.dart';
import 'package:libris_mobile/src/gateway.dart';
import 'package:libris_mobile/src/review.dart';

class ReviewGateway extends Gateway {
  ReviewGateway() : super(Uri.parse('https://example.com'));
  @override
  bool signedIn = true;
  int imports = 0;
  @override
  Future<ShelfPage> readBooks({int offset = 0}) async {
    final entries = <ShelfEntry>[
      if (saved?.read == true) (entryId: saved!.id, bookId: 'book'),
    ];
    return (entries: entries, total: entries.length);
  }

  final removals = <String>[];
  @override
  Future<void> removeFromShelf(String entryId) async {
    removals.add(entryId);
    if (fail) throw const ApiFailure(503);
    saved = null;
  }

  @override
  Future<Book> storedBook(String id) async {
    expect(id, 'book');
    return const Book('Dune', ['Herbert'], id: 'volume');
  }

  @override
  Future<BookPage> browseSearch(String query, {int offset = 0}) async {
    expect(query, 'Dune');
    return BookPage(await discover(), 1);
  }

  int writes = 0;
  bool conflict = false;
  LibraryEntry? saved;

  @override
  Future<LibraryEntry?> libraryEntry(String bookId) async => saved;

  @override
  Future<void> markAsRead(String bookId, LibraryEntry? entry) async {
    expect(bookId, 'book');
    writes++;
    saved = const LibraryEntry('id', true);
    if (conflict) throw const ApiFailure(409);
  }

  Review? mine;
  bool fail = false;

  @override
  Future<List<Book>> discover() async => const [
    Book('Dune', ['Herbert'], id: 'volume'),
  ];

  @override
  Future<String> resolveBook(String volumeId) async {
    expect(volumeId, 'volume');
    imports++;
    return 'book';
  }

  @override
  Future<Review?> myReview(String bookId) async => mine;

  @override
  Future<ReviewPage> reviews(String bookId, {int offset = 0}) async {
    if (fail) throw const ApiFailure(503);
    final items = [
      if (mine?.text != null) mine!,
      const Review('a', 4, 'First'),
      const Review('b', 5, 'Second'),
    ];
    return ReviewPage(
      4.5,
      mine == null ? 2 : 3,
      items.length,
      items.skip(offset).take(1).toList(),
    );
  }

  @override
  Future<void> saveReview(
    String bookId,
    int rating,
    String? text, {
    String? reviewId,
  }) async {
    expect(bookId, 'book');
    expect(reviewId, mine?.id);
    mine = Review('own', rating, text);
  }

  @override
  Future<void> deleteReview(String reviewId) async {
    expect(reviewId, 'own');
    mine = null;
  }
}

class ReadListGateway extends ReviewGateway {
  final offsets = <int>[];
  bool unavailable = true;

  @override
  Future<ShelfPage> readBooks({int offset = 0}) async {
    offsets.add(offset);
    final id = offset == 0 && removals.isEmpty ? 'first' : 'second';
    return (
      entries: [(entryId: 'entry-$id', bookId: id)],
      total: 2 - removals.length,
    );
  }

  @override
  Future<Book> storedBook(String id) async {
    if (id == 'second' && unavailable) throw const ApiFailure(503);
    return Book(id, ['Author $id']);
  }
}

Future<void> tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('removal requires confirmation and retains the book on failure', (
    tester,
  ) async {
    final gateway = ReviewGateway()
      ..saved = const LibraryEntry('entry-id', true);
    await tester.pumpWidget(LibrisApp(gateway: gateway));
    await tester.pumpAndSettle();
    await tap(tester, find.byTooltip('Profile'));
    await tap(tester, find.text('My Shelf'));
    await tap(tester, find.text('Remove from shelf'));
    expect(find.textContaining('“Dune”'), findsOneWidget);
    await tap(tester, find.text('Cancel'));
    expect(gateway.removals, isEmpty);
    gateway.fail = true;
    await tap(tester, find.text('Remove from shelf'));
    await tap(tester, find.text('Remove'));
    expect(find.textContaining('Could not confirm removal'), findsOneWidget);
    expect(find.text('Herbert'), findsOneWidget);
    gateway.fail = false;
    await tap(tester, find.text('Remove from shelf'));
    await tap(tester, find.text('Remove'));
    expect(gateway.removals, ['entry-id', 'entry-id']);
    expect(find.textContaining('haven’t marked'), findsOneWidget);
    expect(find.text('Herbert'), findsNothing);
  });

  testWidgets('removal adjusts the next page offset', (tester) async {
    final gateway = ReadListGateway()..unavailable = false;
    await tester.pumpWidget(LibrisApp(gateway: gateway));
    await tester.pumpAndSettle();
    await tap(tester, find.byTooltip('Profile'));
    await tap(tester, find.text('My Shelf'));
    await tap(tester, find.text('Remove from shelf'));
    await tap(tester, find.text('Remove'));
    expect(gateway.offsets, [0, 0]);
    expect(find.text('Author second'), findsOneWidget);
  });
  testWidgets('completed list keeps earlier books when a title needs retry', (
    tester,
  ) async {
    final gateway = ReadListGateway();
    await tester.pumpWidget(LibrisApp(gateway: gateway));
    await tester.pumpAndSettle();
    await tap(tester, find.byTooltip('Profile'));
    expect(find.byIcon(Icons.shelves), findsOneWidget);
    await tap(tester, find.text('My Shelf'));
    expect(find.widgetWithText(AppBar, 'My Shelf'), findsOneWidget);
    await tap(tester, find.text('Load more books'));
    expect(find.text('Author first'), findsOneWidget);
    gateway.unavailable = false;
    await tap(tester, find.text('Retry'));
    expect(find.text('Author second'), findsOneWidget);
    expect(gateway.offsets, [0, 1]);
    expect(gateway.imports, 0);
    expect(gateway.writes, 0);
  });

  testWidgets('profile lets a reader search and confirm a completed book', (
    tester,
  ) async {
    final gateway = ReviewGateway();
    await tester.pumpWidget(LibrisApp(gateway: gateway));
    await tester.pumpAndSettle();
    await tap(tester, find.byTooltip('Profile'));
    await tap(tester, find.text('My Shelf'));
    expect(find.textContaining('haven’t marked'), findsOneWidget);
    await tap(tester, find.text('Mark as read'));
    await tester.enterText(find.byType(TextField), 'Dune');
    await tap(tester, find.byTooltip('Search books'));
    final result = find.widgetWithText(InkWell, 'Dune');
    await tap(tester, result);
    expect(find.text('Herbert'), findsOneWidget);
    expect(find.text('Ratings & reviews'), findsNothing);
    expect(gateway.writes, 0);
    await tap(tester, find.widgetWithText(FilledButton, 'Mark as read'));
    expect(find.text('Marked as read'), findsOneWidget);
    await tap(tester, find.text('Close'));
    await tap(tester, result);
    expect(find.text('Marked as read'), findsOneWidget);
    expect(gateway.writes, 1);
    await tap(tester, find.text('Close'));
    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.text('Herbert'), findsOneWidget);
    expect(find.textContaining('haven’t marked'), findsNothing);
    expect(gateway.writes, 1);
  });

  testWidgets('guest details do not import a book', (tester) async {
    final gateway = ReviewGateway()..signedIn = false;
    await tester.pumpWidget(LibrisApp(gateway: gateway));
    await tester.pumpAndSettle();
    await tap(tester, find.text('Dune'));
    expect(find.textContaining('Sign in from Profile'), findsOneWidget);
    expect(gateway.imports, 0);
    expect(find.text('Mark as read'), findsNothing);
  });

  testWidgets('completion stays visible after reopening details', (
    tester,
  ) async {
    final gateway = ReviewGateway();
    await tester.pumpWidget(LibrisApp(gateway: gateway));
    await tester.pumpAndSettle();
    await tap(tester, find.text('Dune'));
    await tap(tester, find.text('Mark as read'));
    expect(find.text('Marked as read'), findsOneWidget);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    await tap(tester, find.text('Dune'));
    expect(find.text('Marked as read'), findsOneWidget);
    expect(find.text('Mark as read'), findsNothing);
    expect(gateway.writes, 1);
  });

  testWidgets('rechecks a concurrent completion without repeating the write', (
    tester,
  ) async {
    final gateway = ReviewGateway()
      ..fail = true
      ..conflict = true;
    await tester.pumpWidget(LibrisApp(gateway: gateway));
    await tester.pumpAndSettle();
    await tap(tester, find.text('Dune'));
    expect(gateway.writes, 0);
    await tap(tester, find.text('Mark as read'));
    await tap(tester, find.text('Check reading status'));
    expect(find.text('Marked as read'), findsOneWidget);
    expect(gateway.writes, 1);
    expect(gateway.imports, 1);
  });

  testWidgets('retry, paginate, write, clear text and confirm removal', (
    tester,
  ) async {
    final gateway = ReviewGateway()..fail = true;
    await tester.pumpWidget(LibrisApp(gateway: gateway));
    await tester.pumpAndSettle();
    await tap(tester, find.text('Dune'));
    gateway.fail = false;
    await tap(tester, find.text('Refresh reviews'));
    await tap(tester, find.text('Load more reviews'));
    expect(find.text('Second'), findsOneWidget);
    await tap(tester, find.text('Rate this book'));
    expect(
      tester
          .widget<FilledButton>(find.widgetWithText(FilledButton, 'Save'))
          .onPressed,
      isNull,
    );
    await tap(tester, find.byTooltip('5 of 5 stars'));
    await tester.enterText(find.byType(TextField), '  A favorite  ');
    await tap(tester, find.text('Save'));
    expect(find.text('A favorite'), findsOneWidget);
    expect(gateway.mine?.rating, 5);
    await tap(tester, find.text('Edit'));
    await tap(tester, find.byTooltip('4 of 5 stars'));
    await tester.enterText(find.byType(TextField), '');
    await tap(tester, find.text('Save'));
    expect(gateway.mine?.text, isNull);
    expect(gateway.mine?.rating, 4);
    await tap(tester, find.text('Delete'));
    await tap(tester, find.text('Cancel'));
    expect(gateway.mine, isNotNull);
    await tap(tester, find.text('Delete'));
    await tap(tester, find.widgetWithText(FilledButton, 'Delete'));
    expect(gateway.mine, isNull);
    expect(gateway.imports, 1);
  });
}
