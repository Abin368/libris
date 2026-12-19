import 'package:flutter/material.dart';
import 'gateway.dart';
import 'book_grid.dart';

class CatalogPage extends StatefulWidget {
  const CatalogPage({
    super.key,
    required this.gateway,
    this.search = false,
    this.onSelect,
  });
  final ValueChanged<Book>? onSelect;
  final Gateway gateway;
  final bool search;
  @override
  State<CatalogPage> createState() => _CatalogPageState();
}

class _CatalogPageState extends State<CatalogPage> {
  final query = TextEditingController();
  List<Book> books = [];
  bool loading = false, searched = false, more = false;
  String activeQuery = '';
  String? error;
  int offset = 0;
  int generation = 0;

  @override
  void initState() {
    super.initState();
    if (!widget.search) load();
  }

  Future<void> load({bool append = false}) async {
    final term = append ? activeQuery : query.text.trim();
    if (widget.search && term.isEmpty) return;
    final request = ++generation;
    setState(() {
      loading = true;
      error = null;
    });
    try {
      List<Book> result;
      bool hasMore = false;
      int nextOffset = 0;
      if (widget.search) {
        final page = await widget.gateway.browseSearch(
          term,
          offset: append ? offset : 0,
        );
        result = page.books;
        nextOffset = (append ? offset : 0) + result.length;
        hasMore = result.isNotEmpty && nextOffset < page.total;
      } else {
        result = await widget.gateway.discover();
      }
      if (!mounted || request != generation) return;
      setState(() {
        final seen = <String>{};
        books = [
          ...(append ? books : <Book>[]),
          ...result,
        ].where((book) => seen.add(book.id)).toList();
        offset = nextOffset;
        more = hasMore;
        activeQuery = term;
        searched = true;
      });
    } catch (failure) {
      if (!mounted || request != generation) return;
      setState(() {
        error = switch (failure) {
          ApiFailure(status: 429) =>
            'Too many requests. Please wait a minute and try again.',
          ApiFailure(status: 504) =>
            'The book catalog took too long to respond. Please try again.',
          _ =>
            'Books are unavailable right now. Check your connection and try again.',
        };
      });
    } finally {
      if (mounted && request == generation) setState(() => loading = false);
    }
  }

  @override
  void dispose() {
    query.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Column(
    children: [
      if (widget.search)
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
          child: TextField(
            controller: query,
            maxLength: 200,
            textInputAction: TextInputAction.search,
            decoration: InputDecoration(
              labelText: 'Title, author or ISBN',
              counterText: '',
              suffixIcon: IconButton(
                tooltip: 'Search books',
                onPressed: loading
                    ? null
                    : () {
                        FocusScope.of(context).unfocus();
                        load();
                      },
                icon: const Icon(Icons.search),
              ),
            ),
            onSubmitted: (_) {
              FocusScope.of(context).unfocus();
              load();
            },
          ),
        ),
      Expanded(
        child: RefreshIndicator(
          onRefresh: () => load(),
          child: CustomScrollView(
            key: PageStorageKey(
              widget.search ? 'search-grid' : 'discovery-grid',
            ),
            physics: const AlwaysScrollableScrollPhysics(),
            slivers: [
              if (loading && books.isEmpty)
                const SliverFillRemaining(
                  hasScrollBody: false,
                  child: Center(
                    child: CircularProgressIndicator(
                      semanticsLabel: 'Loading books',
                    ),
                  ),
                )
              else if (books.isEmpty && error == null)
                SliverFillRemaining(
                  hasScrollBody: false,
                  child: Center(
                    child: Padding(
                      padding: const EdgeInsets.all(32),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            widget.search
                                ? Icons.search
                                : Icons.menu_book_outlined,
                            size: 44,
                            color: Colors.white54,
                          ),
                          const SizedBox(height: 16),
                          Text(
                            widget.search && !searched
                                ? 'Find your next chapter.'
                                : 'No books found.',
                            style: Theme.of(context).textTheme.titleLarge,
                          ),
                          const SizedBox(height: 8),
                          Text(
                            widget.search
                                ? 'Search by title, author or ISBN.'
                                : 'Pull down to try again.',
                            textAlign: TextAlign.center,
                            style: const TextStyle(color: Colors.white60),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              if (books.isNotEmpty)
                BookGrid(
                  books: books,
                  gateway: widget.gateway,
                  onSelect: widget.onSelect,
                ),
              if (error != null)
                SliverToBoxAdapter(
                  child: Padding(
                    padding: const EdgeInsets.all(28),
                    child: Column(
                      children: [
                        const Icon(
                          Icons.cloud_off_outlined,
                          size: 36,
                          color: Colors.white54,
                        ),
                        const SizedBox(height: 12),
                        Semantics(
                          liveRegion: true,
                          child: Text(error!, textAlign: TextAlign.center),
                        ),
                        const SizedBox(height: 12),
                        OutlinedButton(
                          onPressed: loading ? null : () => load(),
                          child: const Text('Try again'),
                        ),
                      ],
                    ),
                  ),
                ),
              if (loading && books.isNotEmpty)
                const SliverToBoxAdapter(
                  child: Padding(
                    padding: EdgeInsets.all(20),
                    child: Center(
                      child: CircularProgressIndicator(
                        semanticsLabel: 'Loading books',
                      ),
                    ),
                  ),
                ),
              if (more && !loading && error == null)
                SliverToBoxAdapter(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: OutlinedButton(
                      onPressed: () => load(append: true),
                      child: const Text('Load more books'),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    ],
  );
}
