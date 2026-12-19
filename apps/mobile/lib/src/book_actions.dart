import 'package:flutter/material.dart';
import 'book_reviews.dart';
import 'gateway.dart';

class BookActions extends StatefulWidget {
  const BookActions({
    super.key,
    required this.gateway,
    required this.volumeId,
    this.showReviews = true,
  });
  final bool showReviews;
  final Gateway gateway;
  final String volumeId;

  @override
  State<BookActions> createState() => _BookActionsState();
}

class _BookActionsState extends State<BookActions> {
  late Future<String> book = widget.gateway.resolveBook(widget.volumeId);

  @override
  Widget build(BuildContext context) {
    if (!widget.gateway.signedIn) {
      return const Text(
        'Sign in from Profile to mark this book as read, rate it, and read reviews.',
      );
    }
    return FutureBuilder<String>(
      future: book,
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          if (snapshot.error case ApiFailure(status: 401)) {
            return const Text('Session expired. Sign in again from Profile.');
          }
          return OutlinedButton(
            onPressed: () => setState(() {
              book = widget.gateway.resolveBook(widget.volumeId);
            }),
            child: Text(
              widget.showReviews
                  ? 'Retry loading reading status and reviews'
                  : 'Retry loading reading status',
            ),
          );
        }
        final id = snapshot.data;
        if (id == null) {
          return const LinearProgressIndicator(
            semanticsLabel: 'Loading book details',
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _ReadAction(widget.gateway, id),
            if (widget.showReviews) ...[
              const SizedBox(height: 20),
              BookReviews(gateway: widget.gateway, bookId: id),
            ],
          ],
        );
      },
    );
  }
}

class _ReadAction extends StatefulWidget {
  const _ReadAction(this.gateway, this.bookId);
  final Gateway gateway;
  final String bookId;

  @override
  State<_ReadAction> createState() => _ReadActionState();
}

class _ReadActionState extends State<_ReadAction> {
  LibraryEntry? entry;
  bool busy = false;
  bool read = false;
  String? error;

  @override
  void initState() {
    super.initState();
    update();
  }

  Future<void> update({bool save = false}) async {
    if (busy || read) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      if (save) {
        await widget.gateway.markAsRead(widget.bookId, entry);
        read = true;
      } else {
        entry = await widget.gateway.libraryEntry(widget.bookId);
        read = entry?.read ?? false;
      }
    } catch (e) {
      error = e is ApiFailure && e.status == 401
          ? 'Session expired. Sign in again from Profile.'
          : save
          ? 'Could not confirm the change. Check your reading status before trying again.'
          : 'Could not load your reading status.';
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (busy) {
      return const LinearProgressIndicator(
        semanticsLabel: 'Updating reading status',
      );
    }
    if (error != null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Semantics(liveRegion: true, child: Text(error!)),
          TextButton(
            onPressed: () => update(),
            child: const Text('Check reading status'),
          ),
        ],
      );
    }
    if (read) {
      return Semantics(
        liveRegion: true,
        child: Wrap(
          spacing: 8,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Icon(
              Icons.check_circle,
              color: Theme.of(context).colorScheme.primary,
            ),
            const Text('Marked as read'),
          ],
        ),
      );
    }
    return FilledButton.icon(
      onPressed: () => update(save: true),
      icon: const Icon(Icons.done),
      label: const Text('Mark as read'),
    );
  }
}
