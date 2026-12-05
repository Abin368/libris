import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';

import type { AuthenticatedUser } from './authenticated-user.js';
import { CurrentUser } from './current-user.decorator.js';
import { Public } from './public.decorator.js';
import {
  AuthService,
  type AdminAccount,
  type AuthSession,
} from './auth.service.js';
import { readClientIp } from './client-ip.js';
import {
  type CreateAdminDto,
  createAdminSchema,
} from './dto/admin.dto.js';
import { type LoginDto, loginSchema } from './dto/login.dto.js';
import { type RegisterDto, registerSchema } from './dto/register.dto.js';
import { Roles } from './roles.decorator.js';
import {
  type GoogleOAuthLinkDto,
  googleOAuthLinkSchema,
} from './dto/google-oauth.dto.js';
import {
  type PasswordResetCompleteDto,
  type PasswordResetRequestDto,
  type PasswordResetResendDto,
  type PasswordResetVerifyDto,
  passwordResetCompleteSchema,
  passwordResetRequestSchema,
  passwordResetResendSchema,
  passwordResetVerifySchema,
} from './dto/password-reset.dto.js';
import {
  type RegistrationResendDto,
  type RegistrationVerifyDto,
  registrationResendSchema,
  registrationVerifySchema,
} from './dto/registration-otp.dto.js';
import { GoogleOAuthService } from './google-oauth.service.js';
import { PasswordResetService } from './password-reset.service.js';
import { RegistrationService } from './registration.service.js';
import {
  type CookieReply,
  type CookieRequest,
  RefreshCookieService,
} from './refresh-cookie.service.js';
import type { UserRole } from './user-role.js';

/**
 * Body of register-verify, login and refresh. The refresh token is only ever
 * in the cookie. `user` mirrors `/auth/me` so clients skip an extra round-trip.
 */
export interface AccessTokenResponse {
  accessToken: string;
  tokenType: 'Bearer';
  /** Access token lifetime in seconds. */
  expiresIn: number;
  user: {
    id: string;
    role: UserRole;
  };
}

/** Minimal Fastify reply surface used for OAuth redirects. */
interface RedirectReply extends CookieReply {
  status(code: number): RedirectReply;
  header(name: string, value: string): RedirectReply;
  send(payload?: string): unknown;
}

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly authService: AuthService,
    @Inject(PasswordResetService)
    private readonly passwordReset: PasswordResetService,
    @Inject(RegistrationService)
    private readonly registration: RegistrationService,
    @Inject(GoogleOAuthService)
    private readonly googleOAuth: GoogleOAuthService,
    @Inject(RefreshCookieService)
    private readonly refreshCookie: RefreshCookieService,
  ) {}

  /**
   * Starts registration: emails a six-digit OTP and returns a challenge id.
   * The account and session are created only after `/auth/register/verify`.
   */
  @Public()
  @Post('register')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  register(
    @Body({ schema: registerSchema }) dto: RegisterDto,
    @Req() request: CookieRequest & { ip?: string },
  ) {
    return this.registration.start(dto, readClientIp(request));
  }

  @Public()
  @Post('register/resend')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  resendRegistration(
    @Body({ schema: registrationResendSchema }) dto: RegistrationResendDto,
    @Req() request: CookieRequest & { ip?: string },
  ) {
    return this.registration.resendOtp(dto.challengeId, readClientIp(request));
  }

  @Public()
  @Post('register/verify')
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  async verifyRegistration(
    @Body({ schema: registrationVerifySchema }) dto: RegistrationVerifyDto,
    @Res({ passthrough: true }) reply: CookieReply,
  ): Promise<AccessTokenResponse> {
    const session = await this.registration.verifyOtp(
      dto.challengeId,
      dto.otp,
    );
    return this.respondWith(session, reply);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async login(
    @Body({ schema: loginSchema }) dto: LoginDto,
    @Res({ passthrough: true }) reply: CookieReply,
  ): Promise<AccessTokenResponse> {
    const session = await this.authService.login(dto);
    return this.respondWith(session, reply);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async refresh(
    @Req() request: CookieRequest,
    @Res({ passthrough: true }) reply: CookieReply,
  ): Promise<AccessTokenResponse> {
    const token = this.refreshCookie.read(request);
    if (token === undefined) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    try {
      const session = await this.authService.refresh(token);
      return this.respondWith(session, reply);
    } catch (error) {
      // A rejected cookie is useless; drop it so the client stops sending it.
      if (error instanceof UnauthorizedException) {
        this.refreshCookie.clear(reply);
      }
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async logout(
    @Req() request: CookieRequest,
    @Res({ passthrough: true }) reply: CookieReply,
  ): Promise<void> {
    await this.authService.logout(this.refreshCookie.read(request));
    this.refreshCookie.clear(reply);
  }

  /** Protected by the global guard. Returns only what the token proves; no DB lookup. */
  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return { id: user.id, role: user.role };
  }

  /**
   * Lists administrator accounts. Requires a verified ADMIN access-token role.
   * Never returns password hashes or other secrets.
   */
  @Roles('ADMIN')
  @Get('admins')
  @Header('Cache-Control', 'no-store')
  listAdmins(): Promise<AdminAccount[]> {
    return this.authService.listAdmins();
  }

  /**
   * Creates another administrator with a temporary password. Role is always
   * ADMIN on the server. Does not issue a session for the new account.
   */
  @Roles('ADMIN')
  @Post('admins')
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  createAdmin(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: createAdminSchema }) dto: CreateAdminDto,
  ): Promise<AdminAccount> {
    return this.authService.createAdmin(user.id, dto);
  }

  @Public()
  @Post('password-reset/request')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  requestPasswordReset(
    @Body({ schema: passwordResetRequestSchema }) dto: PasswordResetRequestDto,
    @Req() request: CookieRequest & { ip?: string },
  ) {
    return this.passwordReset.requestReset(dto.email, readClientIp(request));
  }

  @Public()
  @Post('password-reset/resend')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  resendPasswordReset(
    @Body({ schema: passwordResetResendSchema }) dto: PasswordResetResendDto,
    @Req() request: CookieRequest & { ip?: string },
  ) {
    return this.passwordReset.resendOtp(
      dto.challengeId,
      readClientIp(request),
    );
  }

  @Public()
  @Post('password-reset/verify')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  verifyPasswordReset(
    @Body({ schema: passwordResetVerifySchema }) dto: PasswordResetVerifyDto,
  ) {
    return this.passwordReset.verifyOtp(dto.challengeId, dto.otp);
  }

  @Public()
  @Post('password-reset/complete')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  completePasswordReset(
    @Body({ schema: passwordResetCompleteSchema })
    dto: PasswordResetCompleteDto,
  ) {
    return this.passwordReset.completeReset(
      dto.resetToken,
      dto.password,
      dto.confirmPassword,
    );
  }

  /**
   * Starts Google Authorization Code + PKCE. Returns a JSON URL so the
   * gateway can proxy without following redirects itself; the browser
   * navigates to `authorizationUrl`.
   */
  @Public()
  @Get('oauth/google/start')
  @Header('Cache-Control', 'no-store')
  startGoogleOAuth(
    @Query('returnTo') returnTo: string | undefined,
    @Req() request: CookieRequest & { ip?: string },
  ) {
    return this.googleOAuth.start(returnTo, readClientIp(request));
  }

  /**
   * Google redirects here. Sets the refresh cookie on success and redirects
   * the browser to the allowlisted frontend return URL.
   */
  @Public()
  @Get('oauth/google/callback')
  @Header('Cache-Control', 'no-store')
  async googleOAuthCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Res() reply: RedirectReply,
  ): Promise<void> {
    const result = await this.googleOAuth.handleCallback({
      code,
      state,
      error,
    });

    if (result.kind === 'session') {
      this.refreshCookie.set(
        reply,
        result.session.refreshToken,
        result.session.refreshTokenExpiresAt,
      );
      const target = new URL(result.returnTo);
      target.searchParams.set('oauth', 'success');
      reply.status(302).header('Location', target.toString()).send();
      return;
    }

    if (result.kind === 'link_required') {
      const target = new URL(result.returnTo);
      target.searchParams.set('oauth', 'link_required');
      target.searchParams.set('linkChallengeId', result.linkChallengeId);
      reply.status(302).header('Location', target.toString()).send();
      return;
    }

    const target = new URL(result.returnTo);
    target.searchParams.set('oauth', 'error');
    target.searchParams.set('error', result.code);
    reply.status(302).header('Location', target.toString()).send();
  }

  @Public()
  @Post('oauth/google/link')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async linkGoogleAccount(
    @Body({ schema: googleOAuthLinkSchema }) dto: GoogleOAuthLinkDto,
    @Res({ passthrough: true }) reply: CookieReply,
  ): Promise<AccessTokenResponse> {
    const session = await this.googleOAuth.completeLink(
      dto.linkChallengeId,
      dto.password,
    );
    return this.respondWith(session, reply);
  }

  private respondWith(
    session: AuthSession,
    reply: CookieReply,
  ): AccessTokenResponse {
    this.refreshCookie.set(
      reply,
      session.refreshToken,
      session.refreshTokenExpiresAt,
    );
    return {
      accessToken: session.accessToken,
      tokenType: 'Bearer',
      expiresIn: session.expiresIn,
      user: session.user,
    };
  }
}
