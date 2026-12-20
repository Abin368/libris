import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'gateway.dart';

enum _Step { email, code, password }

class EmailAuthPage extends StatefulWidget {
  const EmailAuthPage({
    super.key,
    required this.gateway,
    required this.register,
    required this.initialEmail,
  });
  final Gateway gateway;
  final bool register;
  final String initialEmail;

  @override
  State<EmailAuthPage> createState() => _EmailAuthPageState();
}

class _EmailAuthPageState extends State<EmailAuthPage> {
  late final email = TextEditingController(text: widget.initialEmail);
  final code = TextEditingController();
  final password = TextEditingController();
  final confirmation = TextEditingController();
  EmailChallenge? challenge;
  String? token;
  bool busy = false;
  String? error;
  String? notice;
  Timer? timer;
  int remaining = 0;

  _Step get step => token != null
      ? _Step.password
      : challenge != null
      ? _Step.code
      : _Step.email;

  @override
  void dispose() {
    timer?.cancel();
    email.dispose();
    code.dispose();
    password.dispose();
    confirmation.dispose();
    token = null;
    super.dispose();
  }

  void restart() {
    timer?.cancel();
    code.clear();
    password.clear();
    confirmation.clear();
    setState(() {
      challenge = null;
      token = null;
      error = notice = null;
    });
  }

  void startCooldown(int seconds) {
    timer?.cancel();
    remaining = seconds;
    if (seconds <= 0) return;
    timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      final left = seconds - timer.tick;
      if (left <= 0) timer.cancel();
      setState(() => remaining = left);
    });
  }

  String? validate() {
    switch (step) {
      case _Step.email:
        final address = email.text.trim();
        if (address.length > 254 ||
            !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(address)) {
          return 'Enter a valid email address.';
        }
        if (widget.register) return validatePassword();
      case _Step.code:
        if (code.text.length != 6) return 'Enter the six-digit code.';
      case _Step.password:
        return validatePassword();
    }
    return null;
  }

  String? validatePassword() {
    if (password.text.length < 12 || password.text.length > 128) {
      return 'Use 12 to 128 characters for your password.';
    }
    if (password.text != confirmation.text) {
      return 'Passwords do not match.';
    }
    return null;
  }

  Future<void> submit({bool resend = false}) async {
    if (busy || (resend && remaining > 0)) return;
    final issue = resend ? null : validate();
    setState(() {
      notice = null;
      error = issue;
      busy = issue == null;
    });
    if (issue != null) return;
    FocusScope.of(context).unfocus();
    try {
      if (step == _Step.email || resend) {
        final result = widget.register
            ? (resend
                  ? await widget.gateway.resendRegistration(challenge!.id)
                  : await widget.gateway.register(email.text, password.text))
            : resend
            ? await widget.gateway.resendPasswordReset(challenge!.id)
            : await widget.gateway.requestPasswordReset(email.text.trim());
        if (!mounted) return;
        challenge = result;
        password.clear();
        confirmation.clear();
        code.clear();
        startCooldown(result.resendSeconds);
        if (resend) notice = 'New code sent. Use the latest email.';
      } else if (step == _Step.code) {
        if (widget.register) {
          await widget.gateway.verifyRegistration(challenge!.id, code.text);
          if (!mounted) return;
          timer?.cancel();
          code.clear();
          Navigator.pop(context, email.text.trim().toLowerCase());
          return;
        }
        final result = await widget.gateway.verifyPasswordReset(
          challenge!.id,
          code.text,
        );
        if (!mounted) return;
        timer?.cancel();
        code.clear();
        challenge = null;
        token = result;
      } else {
        await widget.gateway.completePasswordReset(
          token!,
          password.text,
          confirmation.text,
        );
        if (!mounted) return;
        token = null;
        password.clear();
        confirmation.clear();
        Navigator.pop(context, email.text.trim());
        return;
      }
    } catch (failure) {
      if (!mounted) return;
      error = switch (failure) {
        ApiFailure(status: 409) when widget.register =>
          'Email already registered. Sign in or reset your password.',
        ApiFailure(status: 502) =>
          'Could not send the email. Please try again.',
        ApiFailure(status: 429) =>
          'Too many attempts. Please wait before trying again.',
        ApiFailure(status: 400) when step == _Step.code =>
          'Code invalid or expired. Try again or start over.',
        ApiFailure(status: 400) when step == _Step.password =>
          'Reset session expired or invalid. Start over to get a new code.',
        ApiFailure(status: 400) when widget.register =>
          'Check your email and password.',
        ApiFailure(status: 400) =>
          'Check the email address or use your original sign-in method.',
        _ when step == _Step.password =>
          'Could not confirm the reset. Try signing in or start over.',
        _ => 'Could not complete this step. Please try again.',
      };
    }
    if (mounted) setState(() => busy = false);
  }

  Widget passwordField(
    TextEditingController controller,
    String label, {
    bool last = false,
  }) => TextField(
    controller: controller,
    enabled: !busy,
    obscureText: true,
    enableSuggestions: false,
    autocorrect: false,
    autofillHints: const [AutofillHints.newPassword],
    textInputAction: last ? TextInputAction.done : TextInputAction.next,
    onSubmitted: last ? (_) => submit() : null,
    decoration: InputDecoration(labelText: label),
  );

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !busy,
    child: Scaffold(
      appBar: AppBar(
        title: Text(widget.register ? 'Create account' : 'Reset password'),
      ),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(28),
              child: Column(
                key: ValueKey(step),
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Icon(
                    widget.register
                        ? Icons.person_add_outlined
                        : Icons.lock_reset,
                    size: 52,
                    color: Theme.of(context).colorScheme.primary,
                  ),
                  const SizedBox(height: 20),
                  Text(switch (step) {
                    _Step.email =>
                      widget.register
                          ? 'Choose a password with 12 to 128 characters. We will email you a six-digit code.'
                          : 'Enter your account email to receive a six-digit code.',
                    _Step.code =>
                      'Enter the code sent to ${email.text.trim()}.',
                    _Step.password =>
                      'Choose a new password with 12 to 128 characters.',
                  }, textAlign: TextAlign.center),
                  const SizedBox(height: 24),
                  if (step == _Step.email)
                    TextField(
                      controller: email,
                      enabled: !busy,
                      keyboardType: TextInputType.emailAddress,
                      autocorrect: false,
                      autofillHints: const [AutofillHints.email],
                      decoration: const InputDecoration(labelText: 'Email'),
                      textInputAction: widget.register
                          ? TextInputAction.next
                          : TextInputAction.done,
                      onSubmitted: widget.register ? null : (_) => submit(),
                    ),
                  if (step == _Step.code)
                    TextField(
                      controller: code,
                      enabled: !busy,
                      keyboardType: TextInputType.number,
                      autofillHints: const [AutofillHints.oneTimeCode],
                      inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                      maxLength: 6,
                      decoration: const InputDecoration(
                        labelText: 'Verification code',
                      ),
                      onSubmitted: (_) => submit(),
                    )
                  else if (widget.register || step == _Step.password) ...[
                    if (widget.register) const SizedBox(height: 16),
                    passwordField(
                      password,
                      widget.register ? 'Password' : 'New password',
                    ),
                    const SizedBox(height: 16),
                    passwordField(confirmation, 'Confirm password', last: true),
                  ],
                  if (error != null || notice != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 16),
                      child: Semantics(
                        liveRegion: true,
                        child: Text(
                          error ?? notice!,
                          style: TextStyle(
                            color: error == null
                                ? null
                                : Theme.of(context).colorScheme.error,
                          ),
                        ),
                      ),
                    ),
                  const SizedBox(height: 20),
                  if (busy)
                    const LinearProgressIndicator(
                      semanticsLabel: 'Processing request',
                    ),
                  FilledButton(
                    onPressed: busy ? null : () => submit(),
                    child: Text(switch (step) {
                      _Step.email => 'Send code',
                      _Step.code =>
                        widget.register ? 'Verify and sign in' : 'Verify code',
                      _Step.password => 'Reset password',
                    }),
                  ),
                  if (step == _Step.code)
                    TextButton(
                      onPressed: busy || remaining > 0
                          ? null
                          : () => submit(resend: true),
                      child: Text(
                        remaining > 0
                            ? 'Resend code in ${remaining}s'
                            : 'Resend code',
                      ),
                    ),
                  if (step != _Step.email)
                    TextButton(
                      onPressed: busy ? null : restart,
                      child: const Text('Start over'),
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
