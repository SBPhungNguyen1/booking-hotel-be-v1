import { Module } from '@nestjs/common';

import { MediaController } from './media.controller.js';
import { MediaService } from './media.service.js';
import { ImageKitProvider } from './providers/imagekit.provider.js';

@Module({
  controllers: [MediaController],
  providers: [MediaService, ImageKitProvider],
})
export class MediaModule {}
