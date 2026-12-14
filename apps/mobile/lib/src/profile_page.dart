import 'package:flutter/material.dart';
import 'gateway.dart';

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
            widget.gateway.signedIn ? 'Your profile' : 'Welcome to Libris',
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.headlineMedium,
          ),
          const SizedBox(height: 12),
          Text(
            widget.gateway.signedIn
                ? 'You are signed in as ${email.text.trim()}.'
                : 'Explore freely. Sign in to your reading life.',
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
          ],
          FilledButton(
            onPressed: busy ? null : submit,
            child: Text(widget.gateway.signedIn ? 'Sign out' : 'Sign in'),
          ),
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
