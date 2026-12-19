import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:libris_mobile/src/app.dart';
import 'package:libris_mobile/src/book_grid.dart';
import 'package:libris_mobile/src/gateway.dart';

class FakeGateway extends Gateway {
  FakeGateway() : super(Uri.parse('https://example.com'));
  bool fail = false;
  final queries = <String>[];
  @override
  Future<List<Book>> discover() async {
    if (fail) throw const ApiFailure(503);
    return const [
      Book('Dune', ['Frank Herbert'], id: 'dune'),
    ];
  }

  @override
  Future<BookPage> browseSearch(String query, {int offset = 0}) async {
    queries.add('$query:$offset');
    return BookPage([
      Book('Result $offset', const ['Author'], id: '$offset'),
    ], 2);
  }
}

void main() {
  testWidgets('covers use browser embedding and preserve the supplied URL', (
    tester,
  ) async {
    const url = 'https://books.google.com/books/content?id=volume&zoom=1';
    await tester.pumpWidget(
      const MaterialApp(
        home: BookCover(book: Book('Dune', [], coverUrl: url)),
      ),
    );
    final provider =
        tester.widget<Image>(find.byType(Image)).image as NetworkImage;
    expect(provider.url, url);
    expect(provider.webHtmlElementStrategy, WebHtmlElementStrategy.prefer);
    expect(provider.headers, isNull);
  });

  testWidgets('invalid covers show the title without a network request', (
    tester,
  ) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: BookCover(book: Book('Dune', [], coverUrl: 'file:///cover.png')),
      ),
    );
    expect(find.text('Dune'), findsOneWidget);
    expect(find.byType(Image), findsNothing);
  });

  testWidgets(
    'launches book grid; login is only visible under left profile icon',
    (tester) async {
      await tester.pumpWidget(LibrisApp(gateway: FakeGateway()));
      await tester.pumpAndSettle();
      expect(find.text('Dune'), findsOneWidget);
      expect(find.text('Email'), findsNothing);
      expect(find.byType(TabBar), findsNothing);
      await tester.tap(find.byTooltip('Profile'));
      await tester.pumpAndSettle();
      expect(find.text('Email'), findsOneWidget);
      await tester.ensureVisible(find.widgetWithText(FilledButton, 'Sign in'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
      await tester.pumpAndSettle();
      expect(find.text('Enter your email and password.'), findsOneWidget);
      await tester.tap(find.byTooltip('Books'));
      await tester.pumpAndSettle();
      expect(find.text('Email'), findsNothing);
      expect(find.text('Dune'), findsOneWidget);
    },
  );

  testWidgets('guest search paginates and opens book information', (
    tester,
  ) async {
    final gateway = FakeGateway();
    await tester.pumpWidget(LibrisApp(gateway: gateway));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Search'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'Dune');
    await tester.tap(find.byTooltip('Search books'));
    await tester.pumpAndSettle();
    expect(find.text('Result 0'), findsOneWidget);
    await tester.tap(find.text('Load more books'));
    await tester.pumpAndSettle();
    expect(gateway.queries, ['Dune:0', 'Dune:1']);
    expect(find.text('Result 1'), findsOneWidget);
    await tester.tap(find.text('Result 0'));
    await tester.pumpAndSettle();
    expect(find.text('Author'), findsOneWidget);
  });

  testWidgets('discovery failure offers retry without showing login', (
    tester,
  ) async {
    final gateway = FakeGateway()..fail = true;
    await tester.pumpWidget(LibrisApp(gateway: gateway));
    await tester.pumpAndSettle();
    expect(find.text('Try again'), findsOneWidget);
    expect(find.text('Email'), findsNothing);
    gateway.fail = false;
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(find.text('Dune'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  test('rejects credentials and paths in gateway origin', () {
    expect(
      () => Gateway(Uri.parse('https://user:secret@example.com')),
      throwsArgumentError,
    );
    expect(
      () => Gateway(Uri.parse('https://example.com/api')),
      throwsArgumentError,
    );
  });
}
