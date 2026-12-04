import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';

import type { AuthenticatedUser } from './authenticated-user.js';
import { CurrentUser } from './current-user.decorator.js';
import { Public } from './public.decorator.js';
import { AuthService, type AuthSession } from './auth.service.js';
import { type LoginDto, loginSchema } from './dto/login.dto.js';
import { type RegisterDto, registerSchema } from './dto/register.dto.js';
import {
  type CookieReply,
  type CookieRequest,
  RefreshCookieService,
} from './refresh-cookie.service.js';
import type { UserRole } from './user-role.js';

/**
 * Body of register, login and refresh. The refresh token is only ever in the
 * cookie. `user` mirrors `/auth/me` so clients skip an extra round-trip.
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

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly authService: AuthService,
    @Inject(RefreshCookieService)
    private readonly refreshCookie: RefreshCookieService,
  ) {}

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  async register(
    @Body({ schema: registerSchema }) dto: RegisterDto,
    @Res({ passthrough: true }) reply: CookieReply,
  ): Promise<AccessTokenResponse> {
    const session = await this.authService.register(dto);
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
