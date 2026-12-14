import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'src/app.dart';
import 'src/gateway.dart';

void main() {
  const configured = String.fromEnvironment('GATEWAY_ORIGIN');
  final origin = configured.isNotEmpty
      ? Uri.parse(configured)
      : kIsWeb
      ? Uri.parse(Uri.base.origin)
      : Uri.parse('http://10.0.2.2:3000');
  runApp(LibrisApp(gateway: Gateway(origin)));
}
