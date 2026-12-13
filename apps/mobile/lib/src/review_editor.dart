import 'package:flutter/material.dart';
import 'gateway.dart';
import 'review.dart';

class ReviewEditor extends StatefulWidget {
  const ReviewEditor({
    super.key,
    required this.gateway,
    required this.bookId,
    this.review,
  });
  final Gateway gateway;
  final String bookId;
  final Review? review;

  @override
  State<ReviewEditor> createState() => _ReviewEditorState();
}

class _ReviewEditorState extends State<ReviewEditor> {
  late int rating = widget.review?.rating ?? 0;
  late final text = TextEditingController(text: widget.review?.text);
  bool saving = false;
  String? error;

  @override
  void dispose() {
    text.dispose();
    super.dispose();
  }

  Future<void> save() async {
    final trimmed = text.text.trim();
    if (text.text.length > 5000 || rating == 0 || saving) return;
    setState(() {
      saving = true;
      error = null;
    });
    try {
      await widget.gateway.saveReview(
        widget.bookId,
        rating,
        trimmed.isEmpty ? null : trimmed,
        reviewId: widget.review?.id,
      );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        saving = false;
        error = switch (e) {
          ApiFailure(status: 401) => 'Sign out and sign back in from Profile.',
          ApiFailure(status: 409 || 404) =>
            'Your review changed. Reopen the book to refresh.',
          _ => 'Could not save. Please try again.',
        };
      });
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !saving,
    child: AlertDialog(
      scrollable: true,
      insetPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 24),
      title: Text(
        widget.review == null ? 'Rate this book' : 'Edit your rating',
      ),
      content: SizedBox(
        width: 400,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Wrap(
              children: [
                for (int i = 1; i <= 5; i++)
                  Semantics(
                    selected: rating == i,
                    child: IconButton(
                      tooltip: '$i of 5 stars',
                      color: Theme.of(context).colorScheme.primary,
                      icon: Icon(
                        i <= rating
                            ? Icons.star_rounded
                            : Icons.star_outline_rounded,
                        size: 30,
                      ),
                      onPressed: saving
                          ? null
                          : () => setState(() => rating = i),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 16),
            TextField(
              controller: text,
              enabled: !saving,
              minLines: 3,
              maxLines: 7,
              maxLength: 5000,
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(
                labelText: 'Review (optional)',
                alignLabelWithHint: true,
                helperText:
                    widget.review?.text != null && text.text.trim().isEmpty
                    ? 'Saving will remove your written review.'
                    : null,
                helperMaxLines: 2,
                errorText: text.text.length > 5000
                    ? 'Review exceeds the 5,000 character limit.'
                    : null,
              ),
            ),
            if (error != null)
              Semantics(
                liveRegion: true,
                child: Text(
                  error!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
              ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: saving ? null : () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: saving || rating == 0 || text.text.length > 5000
              ? null
              : save,
          child: Text(saving ? 'Saving…' : 'Save'),
        ),
      ],
    ),
  );
}
