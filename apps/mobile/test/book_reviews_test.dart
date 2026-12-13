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

Future<void> tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('guest details do not import a book', (tester) async {
    final gateway = ReviewGateway()..signedIn = false;
    await tester.pumpWidget(LibrisApp(gateway: gateway));
    await tester.pumpAndSettle();
    await tap(tester, find.text('Dune'));
    expect(find.textContaining('Sign in from Profile'), findsOneWidget);
    expect(gateway.imports, 0);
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
