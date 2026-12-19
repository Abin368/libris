import 'package:flutter/material.dart';
import 'book_grid.dart';
import 'gateway.dart';

class ReadBooksPage extends StatefulWidget {
  const ReadBooksPage({
    super.key,
    required this.gateway,
    required this.chooseBook,
  });
  final Gateway gateway;
  final Future<void> Function() chooseBook;

  @override
  State<ReadBooksPage> createState() => _ReadBooksPageState();
}

class _ReadBooksPageState extends State<ReadBooksPage> {
  final entries = <ShelfEntry>[];
  String? removing;
  bool get busy => loading || removing != null;
  final details = <String, Future<Book>>{};
  int offset = 0;
  int total = 0;
  bool loading = false;
  String? error;
  bool retryMore = false;

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load({bool more = false}) async {
    if (busy) return;
    setState(() {
      loading = true;
      error = null;
      retryMore = more;
    });
    try {
      final start = more ? offset : 0;
      final page = await widget.gateway.readBooks(offset: start);
      if (!mounted) return;
      if (!more) {
        entries.clear();
        details.clear();
      }
      final seen = entries.map((entry) => entry.bookId).toSet();
      entries.addAll(page.entries.where((entry) => seen.add(entry.bookId)));
      total = page.total;
      offset = page.entries.isEmpty ? total : start + page.entries.length;
    } catch (e) {
      error = e is ApiFailure && e.status == 401
          ? 'Session expired. Sign in again from Profile.'
          : 'Could not load your completed books.';
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  Future<void> remove(ShelfEntry entry, Book book) async {
    if (busy) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        scrollable: true,
        title: const Text('Remove from shelf?'),
        content: Text(
          'Removing “${book.title}” deletes its saved progress and completion date. Your rating and review will stay.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialog, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialog, true),
            child: const Text('Remove'),
          ),
        ],
      ),
    );
    if (!mounted || confirmed != true || busy) return;
    setState(() => removing = entry.entryId);
    try {
      await widget.gateway.removeFromShelf(entry.entryId);
    } catch (e) {
      if (!mounted) return;
      setState(() => removing = null);
      if (e is ApiFailure && e.status == 404) {
        await load();
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              e is ApiFailure && e.status == 401
                  ? 'Session expired. Sign in again from Profile.'
                  : 'Could not confirm removal. Refresh My Shelf to check.',
            ),
          ),
        );
      }
      return;
    }
    if (!mounted) return;
    setState(() {
      removing = null;
      entries.remove(entry);
      details.remove(entry.bookId);
      // The remaining rows shift up one position on the server.
      offset--;
      total--;
    });
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text('Removed from shelf')));
    if (entries.isEmpty && offset < total) await load();
  }

  Widget row(ShelfEntry entry) => FutureBuilder<Book>(
    key: ValueKey(entry.entryId),
    future: details.putIfAbsent(
      entry.bookId,
      () => widget.gateway.storedBook(entry.bookId),
    ),
    builder: (context, snapshot) {
      if (snapshot.hasError) {
        return ListTile(
          title: const Text('Book details unavailable'),
          trailing: TextButton(
            onPressed: () => setState(() {
              details.remove(entry.bookId);
            }),
            child: const Text('Retry'),
          ),
        );
      }
      final book = snapshot.data;
      if (book == null) {
        return const SizedBox(
          height: 100,
          child: Center(
            child: CircularProgressIndicator(semanticsLabel: 'Loading book'),
          ),
        );
      }
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Row(
          children: [
            SizedBox(
              width: 60,
              height: 90,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(5),
                child: ExcludeSemantics(child: BookCover(book: book)),
              ),
            ),
            const SizedBox(width: 16),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    book.title,
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  if (book.authors.isNotEmpty)
                    Text(
                      book.authors.join(', '),
                      style: const TextStyle(color: Colors.white70),
                    ),
                  TextButton.icon(
                    onPressed: busy ? null : () => remove(entry, book),
                    icon: const Icon(Icons.remove_circle_outline, size: 18),
                    label: Text(
                      removing == entry.entryId
                          ? 'Removing…'
                          : 'Remove from shelf',
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      );
    },
  );

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('My Shelf')),
    body: SafeArea(
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(12),
            child: FilledButton.icon(
              onPressed: busy
                  ? null
                  : () async {
                      await widget.chooseBook();
                      if (mounted) await load();
                    },
              icon: const Icon(Icons.add),
              label: const Text('Mark as read'),
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () => load(),
              child: ListView.builder(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.symmetric(horizontal: 20),
                itemCount: entries.length + 1,
                itemBuilder: (context, index) {
                  if (index < entries.length) return row(entries[index]);
                  if (loading) {
                    return const LinearProgressIndicator(
                      semanticsLabel: 'Loading completed books',
                    );
                  }
                  if (error != null) {
                    return Column(
                      children: [
                        Semantics(liveRegion: true, child: Text(error!)),
                        TextButton(
                          onPressed: () => load(more: retryMore),
                          child: const Text('Try again'),
                        ),
                      ],
                    );
                  }
                  if (entries.isEmpty) {
                    return const Padding(
                      padding: EdgeInsets.symmetric(vertical: 48),
                      child: Text(
                        'You haven’t marked any books as read yet.',
                        textAlign: TextAlign.center,
                      ),
                    );
                  }
                  if (offset < total) {
                    return OutlinedButton(
                      onPressed: busy ? null : () => load(more: true),
                      child: const Text('Load more books'),
                    );
                  }
                  return const SizedBox.shrink();
                },
              ),
            ),
          ),
        ],
      ),
    ),
  );
}
