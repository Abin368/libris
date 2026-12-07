import 'package:flutter/material.dart';
import 'gateway.dart';

class LibrisApp extends StatelessWidget {
  const LibrisApp({super.key, required this.gateway});
  final Gateway gateway;
  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Libris',
    debugShowCheckedModeBanner: false,
    theme: ThemeData(
      brightness: Brightness.dark,
      scaffoldBackgroundColor: const Color(0xFF090909),
      colorScheme: ColorScheme.fromSeed(
        seedColor: const Color(0xFFFFD54F),
        brightness: Brightness.dark,
        primary: const Color(0xFFFFD54F),
      ),
      inputDecorationTheme: const InputDecorationTheme(
        border: OutlineInputBorder(),
      ),
    ),
    home: Home(gateway: gateway),
  );
}

class Home extends StatefulWidget {
  const Home({super.key, required this.gateway});
  final Gateway gateway;
  @override
  State<Home> createState() => _HomeState();
}

class _HomeState extends State<Home> {
  final email = TextEditingController(),
      password = TextEditingController(),
      query = TextEditingController();
  bool signedIn = false, busy = false, searched = false;
  String? error;
  List<Book> books = [];
  Future<void> run(Future<void> Function() action) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await action();
    } catch (e) {
      if (mounted) {
        error = e is ApiFailure && e.status == 401
            ? 'Sign-in expired or credentials invalid. Please sign in again.'
            : 'Unable to complete request. Check your connection and try again.';
      }
      if (mounted && e is ApiFailure && e.status == 401) {
        signedIn = false;
        books = [];
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  void dispose() {
    email.dispose();
    password.dispose();
    query.dispose();
    widget.gateway.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('LIBRIS'),
      actions: [
        if (signedIn)
          IconButton(
            tooltip: 'Sign out',
            onPressed: busy
                ? null
                : () => run(() async {
                    await widget.gateway.logout();
                    if (mounted) {
                      signedIn = false;
                      books = [];
                      searched = false;
                    }
                  }),
            icon: const Icon(Icons.logout),
          ),
      ],
    ),
    body: SafeArea(
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 680),
          child: ListView(
            padding: const EdgeInsets.all(24),
            children: [
              Text(
                'Find your next chapter.',
                style: Theme.of(context).textTheme.headlineLarge,
              ),
              const SizedBox(height: 24),
              if (!signedIn) ...[
                const Text(
                  'Sign in with your Libris account to explore books.',
                ),
                const SizedBox(height: 24),
                TextField(
                  controller: email,
                  enabled: !busy,
                  keyboardType: TextInputType.emailAddress,
                  autocorrect: false,
                  decoration: const InputDecoration(labelText: 'Email'),
                ),
                const SizedBox(height: 16),
                TextField(
                  controller: password,
                  enabled: !busy,
                  obscureText: true,
                  autocorrect: false,
                  enableSuggestions: false,
                  decoration: const InputDecoration(labelText: 'Password'),
                ),
                const SizedBox(height: 24),
                FilledButton(
                  onPressed: busy
                      ? null
                      : () {
                          if (email.text.trim().isEmpty ||
                              password.text.isEmpty) {
                            setState(
                              () => error = 'Enter your email and password.',
                            );
                            return;
                          }
                          run(() async {
                            await widget.gateway.login(
                              email.text,
                              password.text,
                            );
                            if (mounted) {
                              password.clear();
                              signedIn = true;
                            }
                          });
                        },
                  child: const Text('Sign in'),
                ),
              ] else ...[
                TextField(
                  controller: query,
                  enabled: !busy,
                  decoration: const InputDecoration(
                    labelText: 'Title, author or ISBN',
                  ),
                ),
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: busy
                      ? null
                      : () {
                          if (query.text.trim().isEmpty) {
                            setState(() => error = 'Enter a search term.');
                            return;
                          }
                          run(() async {
                            final result = await widget.gateway.search(
                              query.text,
                            );
                            if (mounted) {
                              books = result;
                              searched = true;
                            }
                          });
                        },
                  child: const Text('Search books'),
                ),
                if (searched && books.isEmpty && !busy)
                  const Text('No books found. Try another search.'),
                for (final book in books)
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.menu_book),
                      title: Text(book.title),
                      subtitle: Text(book.authors.join(', ')),
                    ),
                  ),
              ],
              if (busy)
                const Padding(
                  padding: EdgeInsets.all(24),
                  child: Center(
                    child: CircularProgressIndicator(semanticsLabel: 'Loading'),
                  ),
                ),
              if (error != null)
                Semantics(
                  liveRegion: true,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 16),
                    child: Text(error!),
                  ),
                ),
            ],
          ),
        ),
      ),
    ),
  );
}
