import 'package:flutter/material.dart';
import 'src/app.dart';
import 'src/gateway.dart';

void main() => runApp(
  LibrisApp(
    gateway: Gateway(
      Uri.parse(
        const String.fromEnvironment(
          'GATEWAY_ORIGIN',
          defaultValue: 'http://10.0.2.2:3000',
        ),
      ),
    ),
  ),
);
