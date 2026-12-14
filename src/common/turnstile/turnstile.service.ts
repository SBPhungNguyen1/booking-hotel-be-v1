import {
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class TurnstileService {
  constructor(private readonly configService: ConfigService) {}

  async verify(token: string): Promise<void> {
    const secretKey = this.configService.getOrThrow<string>(
      'CLOUDFLARE_TURNSTILE_SECRET_KEY',
    );

    const body = new URLSearchParams({
      secret: secretKey,
      response: token,
    });

    let response: Response;

    try {
      response = await fetch(
        'https://challenges.cloudflare.com/turnstile/v0/siteverify',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body,
        },
      );
    } catch {
      throw new InternalServerErrorException(
        'Unable to verify Turnstile token',
      );
    }

    if (!response.ok) {
      throw new InternalServerErrorException(
        'Unable to verify Turnstile token',
      );
    }

    let result: { success: boolean };

    try {
      result = await response.json();
    } catch {
      throw new InternalServerErrorException(
        'Unable to verify Turnstile token',
      );
    }

    if (!result.success) {
      throw new ForbiddenException('Turnstile verification failed');
    }
  }
}
