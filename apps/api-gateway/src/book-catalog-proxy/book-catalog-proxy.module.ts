import { Module } from '@nestjs/common';
import { RateLimitModule } from '../rate-limit/rate-limit.module.js';

import { BookCatalogProxyController } from './book-catalog-proxy.controller.js';
import { BookCatalogProxyService } from './book-catalog-proxy.service.js';
import { BookCatalogProxySettings } from './book-catalog-proxy.settings.js';

@Module({
  imports: [RateLimitModule],
  controllers: [BookCatalogProxyController],
  providers: [BookCatalogProxySettings, BookCatalogProxyService],
})
export class BookCatalogProxyModule {}
