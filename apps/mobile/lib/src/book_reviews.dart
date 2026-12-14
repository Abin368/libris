import 'package:flutter/material.dart';
import 'gateway.dart';
import 'review.dart';
import 'review_editor.dart';

class BookReviews extends StatefulWidget {
  const BookReviews({super.key, required this.gateway, required this.volumeId});
  final Gateway gateway;
  final String volumeId;

  @override
  State<BookReviews> createState() => _BookReviewsState();
}

class _BookReviewsState extends State<BookReviews> {
  String? bookId;
  ReviewPage? page;
  Review? mine;
  final reviews = <String, Review>{};
  int offset = 0;
  bool busy = false;
  String? error;

  @override
  void initState() {
    super.initState();
    if (widget.gateway.signedIn) load();
  }

  Future<void> load({bool more = false}) async {
    setState(() {
      busy = true;
      error = null;
      if (!more) {
        page = null;
        reviews.clear();
        offset = 0;
      }
    });
    try {
      final gateway = widget.gateway;
      bookId ??= await gateway.resolveBook(widget.volumeId);
      if (!mounted) return;
      if (!more) mine = await gateway.myReview(bookId!);
      if (!mounted) return;
      final result = await gateway.reviews(bookId!, offset: offset);
      page = result;
      // Count server rows even when the reader's own review is pinned above.
      offset += result.items.length;
      if (result.items.isEmpty) offset = result.reviewCount;
      for (final review in result.items) {
        if (review.id != mine?.id) reviews[review.id] = review;
      }
    } catch (e) {
      error = e is ApiFailure && e.status == 401
          ? 'Session expired. Sign out and sign back in from Profile.'
          : 'Could not load reviews.';
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> edit() async {
    final saved = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (_) =>
          ReviewEditor(gateway: widget.gateway, bookId: bookId!, review: mine),
    );
    if (mounted && saved == true) await load();
  }

  Future<void> remove() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete your rating?'),
        content: const Text(
          'This also removes any written review. This cannot be undone.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (!mounted || confirmed != true) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await widget.gateway.deleteReview(mine!.id);
    } catch (_) {
      if (mounted) {
        setState(() {
          busy = false;
          error = 'Could not confirm deletion. Refresh to check your rating.';
        });
      }
      return;
    }
    if (mounted) await load();
  }

  Widget entry(Review review, {bool own = false}) => Padding(
    padding: const EdgeInsets.only(top: 16),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 10,
          children: [
            Text(
              own ? 'Your rating' : 'Reader',
              style: Theme.of(context).textTheme.titleSmall,
            ),
            Text(
              '★' * review.rating,
              semanticsLabel: '${review.rating} of 5 stars',
              style: TextStyle(
                color: Theme.of(context).colorScheme.primary,
                letterSpacing: 2,
              ),
            ),
          ],
        ),
        if (review.text != null)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: SelectableText(review.text!),
          ),
        if (own)
          Wrap(
            children: [
              TextButton(
                onPressed: busy ? null : edit,
                child: const Text('Edit'),
              ),
              TextButton(
                onPressed: busy ? null : remove,
                child: const Text('Delete'),
              ),
            ],
          ),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final summary = page;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Ratings & reviews', style: theme.textTheme.titleLarge),
        const SizedBox(height: 12),
        if (!widget.gateway.signedIn)
          const Text(
            'Sign in from Profile to rate this book and read reviews.',
          ),
        if (summary != null) ...[
          Wrap(
            spacing: 12,
            runSpacing: 4,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                summary.average == null
                    ? 'No ratings yet'
                    : '★ ${summary.average!.toStringAsFixed(1)} / 5',
                style: theme.textTheme.titleMedium?.copyWith(
                  color: theme.colorScheme.primary,
                ),
              ),
              Text(
                '${summary.ratingCount} ${summary.ratingCount == 1 ? "rating" : "ratings"} · ${summary.reviewCount} ${summary.reviewCount == 1 ? "review" : "reviews"}',
              ),
            ],
          ),
          if (mine != null)
            entry(mine!, own: true)
          else
            Padding(
              padding: const EdgeInsets.only(top: 14),
              child: FilledButton.icon(
                onPressed: busy ? null : edit,
                icon: const Icon(Icons.star_outline),
                label: const Text('Rate this book'),
              ),
            ),
          if (summary.reviewCount == 0)
            const Padding(
              padding: EdgeInsets.only(top: 16),
              child: Text('No written reviews yet.'),
            ),
          for (final review in reviews.values) entry(review),
          if (offset < summary.reviewCount && !busy && error == null)
            TextButton(
              onPressed: () => load(more: true),
              child: const Text('Load more reviews'),
            ),
        ],
        if (busy)
          const Padding(
            padding: EdgeInsets.only(top: 16),
            child: LinearProgressIndicator(semanticsLabel: 'Updating reviews'),
          ),
        if (error != null) ...[
          Semantics(
            liveRegion: true,
            child: Text(
              error!,
              style: TextStyle(color: theme.colorScheme.error),
            ),
          ),
          TextButton(
            onPressed: () => load(),
            child: const Text('Refresh reviews'),
          ),
        ],
      ],
    );
  }
}
