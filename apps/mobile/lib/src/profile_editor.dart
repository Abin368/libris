import 'package:flutter/material.dart';
import 'gateway.dart';
import 'user_profile.dart';

class ProfileEditor extends StatefulWidget {
  const ProfileEditor({super.key, required this.gateway});
  final Gateway gateway;

  @override
  State<ProfileEditor> createState() => _ProfileEditorState();
}

class _ProfileEditorState extends State<ProfileEditor> {
  final form = GlobalKey<FormState>();
  final name = TextEditingController();
  final bio = TextEditingController();
  final avatar = TextEditingController();
  final genres = <String>{};
  UserProfile? original;
  bool busy = false;
  String? error;

  @override
  void initState() {
    super.initState();
    load();
  }

  @override
  void dispose() {
    name.dispose();
    bio.dispose();
    avatar.dispose();
    super.dispose();
  }

  String failure(Object e, String fallback) => switch (e) {
    ApiFailure(status: 401) =>
      'Session expired. Sign out and sign back in from Profile.',
    ApiFailure(status: 400) => 'Check your profile details and try again.',
    _ => fallback,
  };

  Future<void> load() async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final profile = await widget.gateway.myProfile();
      if (!mounted) return;
      name.text = profile.displayName ?? '';
      bio.text = profile.bio ?? '';
      avatar.text = profile.avatarUrl ?? '';
      genres.addAll(profile.preferredGenres);
      original = profile;
    } catch (e) {
      error = failure(e, 'Could not load your profile.');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> save() async {
    if (busy || !form.currentState!.validate()) return;
    final before = original!;
    final edited = UserProfile(
      displayName: name.text.trim().isEmpty ? null : name.text.trim(),
      bio: bio.text == (before.bio ?? '')
          ? before.bio
          : bio.text.trim().isEmpty
          ? null
          : bio.text,
      avatarUrl: avatar.text.trim().isEmpty ? null : avatar.text.trim(),
      preferredGenres: genres.toList(),
    );
    if (edited.changesFrom(before).isEmpty) {
      Navigator.pop(context);
      return;
    }
    FocusScope.of(context).unfocus();
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final saved = await widget.gateway.updateProfile(before, edited);
      if (mounted) Navigator.pop(context, saved);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        busy = false;
        error = failure(e, 'Could not save your profile. Please try again.');
      });
    }
  }

  String? validateAvatar(String? value) {
    final text = value?.trim() ?? '';
    if (text.isEmpty) return null;
    final uri = Uri.tryParse(text);
    if (uri == null ||
        !['http', 'https'].contains(uri.scheme) ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty ||
        RegExp(r'\s').hasMatch(text)) {
      return 'Enter a valid http:// or https:// image URL.';
    }
    return text.length > 2048 ? 'Use up to 2,048 characters.' : null;
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Update profile')),
    body: SafeArea(
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 520),
          child: original == null
              ? busy
                    ? const CircularProgressIndicator(
                        semanticsLabel: 'Loading profile',
                      )
                    : Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Semantics(liveRegion: true, child: Text(error!)),
                          TextButton(
                            onPressed: load,
                            child: const Text('Try again'),
                          ),
                        ],
                      )
              : SingleChildScrollView(
                  padding: const EdgeInsets.all(24),
                  child: Form(
                    key: form,
                    autovalidateMode: AutovalidateMode.onUserInteraction,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        TextFormField(
                          controller: name,
                          enabled: !busy,
                          textInputAction: TextInputAction.next,
                          decoration: const InputDecoration(
                            labelText: 'Display name',
                          ),
                          maxLength: 100,
                          validator: (value) {
                            final text = value?.trim() ?? '';
                            if (text.isEmpty &&
                                (original!.displayName != null ||
                                    name.text.isNotEmpty)) {
                              return 'Enter a display name.';
                            }
                            return text.length > 100
                                ? 'Use up to 100 characters.'
                                : null;
                          },
                        ),
                        const SizedBox(height: 12),
                        TextFormField(
                          controller: bio,
                          enabled: !busy,
                          decoration: const InputDecoration(
                            labelText: 'Bio',
                            alignLabelWithHint: true,
                          ),
                          minLines: 3,
                          maxLines: 6,
                          maxLength: 500,
                          validator: (text) => (text?.length ?? 0) > 500
                              ? 'Use up to 500 characters.'
                              : null,
                        ),
                        const SizedBox(height: 12),
                        TextFormField(
                          controller: avatar,
                          enabled: !busy,
                          keyboardType: TextInputType.url,
                          autocorrect: false,
                          decoration: const InputDecoration(
                            labelText: 'Avatar URL',
                            hintText: 'https://',
                          ),
                          validator: validateAvatar,
                        ),
                        const SizedBox(height: 24),
                        Text(
                          'Preferred genres',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        const SizedBox(height: 8),
                        Wrap(
                          spacing: 8,
                          runSpacing: 4,
                          children: [
                            for (final option in genreLabels.entries)
                              FilterChip(
                                label: Text(option.value),
                                selected: genres.contains(option.key),
                                onSelected: busy
                                    ? null
                                    : (selected) => setState(() {
                                        if (selected) {
                                          genres.add(option.key);
                                        } else {
                                          genres.remove(option.key);
                                        }
                                      }),
                              ),
                          ],
                        ),
                        const SizedBox(height: 20),
                        if (error != null)
                          Semantics(
                            liveRegion: true,
                            child: Text(
                              error!,
                              style: TextStyle(
                                color: Theme.of(context).colorScheme.error,
                              ),
                            ),
                          ),
                        FilledButton(
                          onPressed: busy ? null : save,
                          child: Text(busy ? 'Saving…' : 'Save changes'),
                        ),
                        TextButton(
                          onPressed: busy ? null : () => Navigator.pop(context),
                          child: const Text('Cancel'),
                        ),
                      ],
                    ),
                  ),
                ),
        ),
      ),
    ),
  );
}
