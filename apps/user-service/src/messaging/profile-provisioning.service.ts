import { Inject, Injectable, Logger } from '@nestjs/common';

import { Prisma } from '../generated/prisma/client.js';
import type { UserRegisteredV1Payload } from '../events/registration-events.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';

const isProcessedEventUniqueViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/**
 * Idempotent profile provisioning for Auth `UserRegistered.v1` events.
 */
@Injectable()
export class ProfileProvisioningService {
  private readonly logger = new Logger(ProfileProvisioningService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ProfilesService) private readonly profiles: ProfilesService,
  ) {}

  async handleUserRegistered(payload: UserRegisteredV1Payload): Promise<void> {
    const { eventId, userId } = payload;

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.processedRegistrationEvent.findUnique({
        where: { eventId },
        select: { eventId: true },
      });
      if (existing !== null) {
        return;
      }

      await this.profiles.ensureProfileWithinTransaction(tx, userId);

      try {
        await tx.processedRegistrationEvent.create({
          data: { eventId, userId },
        });
      } catch (error) {
        if (isProcessedEventUniqueViolation(error)) {
          return;
        }
        throw error;
      }
    });
  }
}