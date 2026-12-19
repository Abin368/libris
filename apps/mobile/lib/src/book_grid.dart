import 'package:flutter/material.dart';
import 'gateway.dart';
import 'book_actions.dart';

class BookGrid extends StatelessWidget {
  const BookGrid({
    super.key,
    required this.books,
    required this.gateway,
    this.onSelect,
  });
  final ValueChanged<Book>? onSelect;
  final Gateway gateway;
  final List<Book> books;

  @override
  Widget build(BuildContext context) => SliverPadding(
    padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
    sliver: SliverLayoutBuilder(
      builder: (context, constraints) {
        final columns = constraints.crossAxisExtent < 340
            ? 3
            : constraints.crossAxisExtent < 600
            ? 4
            : 6;
        return SliverGrid(
          gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: columns,
            crossAxisSpacing: 8,
            mainAxisSpacing: 9,
            childAspectRatio: 0.66,
          ),
          delegate: SliverChildBuilderDelegate((context, index) {
            final book = books[index];
            return Semantics(
              label:
                  '${book.title}${book.authors.isEmpty ? '' : ', by ${book.authors.join(', ')}'}',
              button: true,
              child: Tooltip(
                message: book.title,
                child: Material(
                  color: const Color(0xFF29323A),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(4),
                    side: const BorderSide(
                      color: Color(0xFF46505A),
                      width: 0.7,
                    ),
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: InkWell(
                    onTap: () {
                      if (onSelect != null) {
                        onSelect!(book);
                        return;
                      }
                      showModalBottomSheet<void>(
                        context: context,
                        showDragHandle: true,
                        isScrollControlled: true,
                        constraints: BoxConstraints(
                          maxHeight: MediaQuery.sizeOf(context).height * 0.85,
                        ),
                        builder: (context) => SafeArea(
                          child: SingleChildScrollView(
                            padding: const EdgeInsets.fromLTRB(24, 0, 24, 28),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  book.title,
                                  style: Theme.of(
                                    context,
                                  ).textTheme.headlineSmall,
                                ),
                                const SizedBox(height: 8),
                                Text(
                                  book.authors.join(', '),
                                  style: const TextStyle(color: Colors.white60),
                                ),
                                if (book.description
                                    case final description?) ...[
                                  const SizedBox(height: 20),
                                  Text(
                                    description.replaceAll(
                                      RegExp(r'<[^>]*>'),
                                      '',
                                    ),
                                  ),
                                ],
                                const Divider(height: 36),
                                BookActions(
                                  gateway: gateway,
                                  volumeId: book.id,
                                ),
                              ],
                            ),
                          ),
                        ),
                      );
                    },
                    child: ExcludeSemantics(child: BookCover(book: book)),
                  ),
                ),
              ),
            );
          }, childCount: books.length),
        );
      },
    ),
  );
}

class BookCover extends StatelessWidget {
  const BookCover({super.key, required this.book});
  final Book book;
  @override
  Widget build(BuildContext context) {
    final uri = Uri.tryParse(book.coverUrl ?? '');
    if (uri == null ||
        !['http', 'https'].contains(uri.scheme) ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty) {
      return fallback();
    }
    return Image.network(
      uri.toString(),
      // Google Books permits image embedding but omits CORS headers for byte reads.
      webHtmlElementStrategy: WebHtmlElementStrategy.prefer,
      fit: BoxFit.cover,
      width: double.infinity,
      height: double.infinity,
      errorBuilder: (_, error, stack) => fallback(),
      loadingBuilder: (_, child, progress) =>
          progress == null ? child : fallback(),
    );
  }

  Widget fallback() => Padding(
    padding: const EdgeInsets.all(8),
    child: Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        const Icon(
          Icons.menu_book_outlined,
          color: Color(0xFFFFD54F),
          size: 24,
        ),
        const SizedBox(height: 8),
        Flexible(
          child: Text(
            book.title,
            maxLines: 4,
            overflow: TextOverflow.ellipsis,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 11, height: 1.2),
          ),
        ),
      ],
    ),
  );
}
