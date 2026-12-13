import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'gateway.dart';
import 'catalog_page.dart';
import 'profile_page.dart';

const libraryBackground = Color(0xFF191E23);
const libraryAccent = Color(0xFFFFD54F);

class LibrisApp extends StatelessWidget {
  const LibrisApp({super.key, required this.gateway});
  final Gateway gateway;

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Libris',
    debugShowCheckedModeBanner: false,
    theme: ThemeData(
      brightness: Brightness.dark,
      scaffoldBackgroundColor: libraryBackground,
      colorScheme: ColorScheme.fromSeed(
        seedColor: libraryAccent,
        brightness: Brightness.dark,
        primary: libraryAccent,
        surface: libraryBackground,
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        surfaceTintColor: Colors.transparent,
        centerTitle: true,
        systemOverlayStyle: SystemUiOverlayStyle.light,
      ),
      inputDecorationTheme: const InputDecorationTheme(
        border: OutlineInputBorder(),
        filled: true,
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
  int selected = 1;

  @override
  void dispose() {
    widget.gateway.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnnotatedRegion<SystemUiOverlayStyle>(
    value: const SystemUiOverlayStyle(
      statusBarColor: Colors.black,
      statusBarIconBrightness: Brightness.light,
      systemNavigationBarColor: Color(0xFF34434F),
      systemNavigationBarIconBrightness: Brightness.light,
    ),
    child: Scaffold(
      appBar: AppBar(
        toolbarHeight: 76,
        title: const Text(
          'Libris',
          style: TextStyle(
            fontSize: 30,
            fontWeight: FontWeight.w800,
            letterSpacing: -1,
          ),
        ),
      ),
      body: SafeArea(
        top: false,
        bottom: false,
        child: IndexedStack(
          index: selected,
          children: [
            ProfilePage(gateway: widget.gateway),
            CatalogPage(gateway: widget.gateway),
            CatalogPage(gateway: widget.gateway, search: true),
          ],
        ),
      ),
      bottomNavigationBar: ColoredBox(
        color: const Color(0xFF34434F),
        child: SafeArea(
          top: false,
          child: SizedBox(
            height: 68,
            child: Row(
              children: [
                destination(0, Icons.person_outline_rounded, 'Profile'),
                destination(1, Icons.menu_book_rounded, 'Books'),
                destination(2, Icons.search_rounded, 'Search'),
              ],
            ),
          ),
        ),
      ),
    ),
  );

  Widget destination(int index, IconData icon, String label) => Expanded(
    child: Center(
      child: Semantics(
        selected: selected == index,
        child: IconButton(
          tooltip: label,
          style: IconButton.styleFrom(
            minimumSize: const Size(68, 48),
            backgroundColor: selected == index
                ? const Color(0xFF273640)
                : Colors.transparent,
            foregroundColor: selected == index
                ? libraryAccent
                : const Color(0xFFB0BEC8),
          ),
          icon: Icon(icon, size: 28),
          onPressed: () {
            FocusScope.of(context).unfocus();
            setState(() => selected = index);
          },
        ),
      ),
    ),
  );
}
