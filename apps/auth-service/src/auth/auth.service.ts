import {
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';

import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { RegisterDto } from './dto/register.dto.js';
import { PasswordService } from './password.service.js';

/** Public representation of a newly registered user (never contains secrets). */
export interface RegisteredUser {
  id: string;
  email: string;
  createdAt: Date;
}

const EMAIL_TAKEN_MESSAGE = 'An account with this email already exists';

const isUniqueConstraintViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PasswordService) private readonly passwords: PasswordService,
  ) {}

  /**
   * Registers a user. `email` is expected to be already normalized by the
   * request validation (trimmed + lower-cased).
   */
  async register({ email, password }: RegisterDto): Promise<RegisteredUser> {
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(EMAIL_TAKEN_MESSAGE);
    }

    const passwordHash = await this.passwords.hash(password);

    try {
      // `select` keeps passwordHash from ever leaving the persistence layer;
      // the explicit mapping below guarantees the response shape regardless.
      const user = await this.prisma.user.create({
        data: { email, passwordHash },
        select: { id: true, email: true, createdAt: true },
      });
      return { id: user.id, email: user.email, createdAt: user.createdAt };
    } catch (error) {
      // A concurrent request may have registered the same email between the
      // lookup above and this insert; the unique index is the source of truth.
      if (isUniqueConstraintViolation(error)) {
        throw new ConflictException(EMAIL_TAKEN_MESSAGE);
      }

      // Log only the error type: persistence errors may embed query details.
      this.logger.error(
        `User creation failed (${error instanceof Error ? error.name : 'unknown error'})`,
      );
      throw new InternalServerErrorException('Registration failed');
    }
  }
}
