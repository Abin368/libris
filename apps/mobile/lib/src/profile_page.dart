import 'package:flutter/material.dart';
import 'book_actions.dart';
import 'catalog_page.dart';
import 'gateway.dart';
import 'read_books_page.dart';
import 'profile_editor.dart';
import 'email_auth_page.dart';
import 'user_profile.dart';

class ProfilePage extends StatefulWidget {
  const ProfilePage({super.key, required this.gateway});
  final Gateway gateway;
  @override
  State<ProfilePage> createState() => _ProfilePageState();
}

class _ProfilePageState extends State<ProfilePage> {
  final email = TextEditingController(), password = TextEditingController();
  bool busy = false;
  String? error;
  String? displayName;

  Future<void> editProfile() async {
    ScaffoldMessenger.of(context).removeCurrentSnackBar();
    final saved = await Navigator.of(context).push<UserProfile>(
      MaterialPageRoute(builder: (_) => ProfileEditor(gateway: widget.gateway)),
    );
    if (!mounted || saved == null) return;
    setState(() => displayName = saved.displayName);
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text('Profile updated')));
  }

  Future<void> chooseBook() async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (pageContext) => Scaffold(
          appBar: AppBar(title: const Text('Mark as read')),
          body: SafeArea(
            child: CatalogPage(
              gateway: widget.gateway,
              search: true,
              onSelect: (book) => showDialog<void>(
                context: pageContext,
                builder: (dialogContext) => AlertDialog(
                  scrollable: true,
                  title: Text(book.title),
                  content: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (book.authors.isNotEmpty) ...[
                        Text(book.authors.join(', ')),
                        const SizedBox(height: 20),
                      ],
                      BookActions(
                        gateway: widget.gateway,
                        volumeId: book.id,
                        showReviews: false,
                      ),
                    ],
                  ),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.pop(dialogContext),
                      child: const Text('Close'),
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

  Future<void> openEmailAuth({required bool register}) async {
    FocusScope.of(context).unfocus();
    password.clear();
    setState(() => error = null);
    final address = await Navigator.of(context).push<String>(
      MaterialPageRoute(
        builder: (_) => EmailAuthPage(
          register: register,
          gateway: widget.gateway,
          initialEmail: email.text.trim(),
        ),
      ),
    );
    if (!mounted || address == null) return;
    setState(() => email.text = address);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          register
              ? 'Account created. Welcome to Libris!'
              : 'Password updated. Sign in with your new password.',
        ),
      ),
    );
  }

  Future<void> submit() async {
    if (busy) return;
    if (!widget.gateway.signedIn &&
        (email.text.trim().isEmpty || password.text.isEmpty)) {
      setState(() => error = 'Enter your email and password.');
      return;
    }
    setState(() {
      busy = true;
      error = null;
    });
    FocusScope.of(context).unfocus();
    try {
      if (widget.gateway.signedIn) {
        await widget.gateway.logout();
        displayName = null;
      } else {
        await widget.gateway.login(email.text, password.text);
        password.clear();
      }
    } catch (failure) {
      if (mounted) {
        setState(
          () => error = failure is ApiFailure && failure.status == 401
              ? 'Email or password is incorrect. Please try again.'
              : 'Unable to connect. Please try again.',
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  void dispose() {
    email.dispose();
    password.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Center(
    child: ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 480),
      child: ListView(
        padding: const EdgeInsets.all(28),
        children: [
          const SizedBox(height: 28),
          const Icon(
            Icons.person_outline_rounded,
            size: 52,
            color: Color(0xFFFFD54F),
          ),
          const SizedBox(height: 24),
          Text(
            widget.gateway.signedIn
                ? displayName ?? 'Your profile'
                : 'Welcome to Libris',
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.headlineMedium,
          ),
          const SizedBox(height: 12),
          Text(
            widget.gateway.signedIn
                ? 'You are signed in as ${email.text.trim()}.'
                : 'Sign in to mark books as read and save your ratings.',
            textAlign: TextAlign.center,
            style: const TextStyle(color: Colors.white60),
          ),
          const SizedBox(height: 32),
          if (!widget.gateway.signedIn) ...[
            TextField(
              controller: email,
              enabled: !busy,
              keyboardType: TextInputType.emailAddress,
              textInputAction: TextInputAction.next,
              autocorrect: false,
              autofillHints: const [AutofillHints.username],
              decoration: const InputDecoration(labelText: 'Email'),
            ),
            const SizedBox(height: 16),
            TextField(
              controller: password,
              enabled: !busy,
              obscureText: true,
              autocorrect: false,
              enableSuggestions: false,
              autofillHints: const [AutofillHints.password],
              onSubmitted: (_) => submit(),
              decoration: const InputDecoration(labelText: 'Password'),
            ),
            const SizedBox(height: 24),
            FilledButton(
              onPressed: busy ? null : submit,
              child: const Text('Sign in'),
            ),
            TextButton(
              onPressed: busy ? null : () => openEmailAuth(register: false),
              child: const Text('Forgot password?'),
            ),
            OutlinedButton.icon(
              onPressed: busy ? null : () => openEmailAuth(register: true),
              icon: const Icon(Icons.person_add_outlined),
              label: const Text('Create account'),
            ),
          ] else ...[
            FilledButton.icon(
              onPressed: busy
                  ? null
                  : () => Navigator.of(context).push<void>(
                      MaterialPageRoute(
                        builder: (_) => ReadBooksPage(
                          gateway: widget.gateway,
                          chooseBook: chooseBook,
                        ),
                      ),
                    ),
              icon: const Icon(Icons.shelves),
              label: const Text('My Shelf'),
            ),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: busy ? null : editProfile,
              icon: const Icon(Icons.edit_outlined),
              label: const Text('Update profile'),
            ),
            const SizedBox(height: 12),
            TextButton(
              onPressed: busy ? null : submit,
              child: const Text('Sign out'),
            ),
          ],
          if (busy)
            const Padding(
              padding: EdgeInsets.all(20),
              child: Center(
                child: CircularProgressIndicator(
                  semanticsLabel: 'Signing in or out',
                ),
              ),
            ),
          if (error != null)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 16),
              child: Semantics(liveRegion: true, child: Text(error!)),
            ),
        ],
      ),
    ),
  );
}
