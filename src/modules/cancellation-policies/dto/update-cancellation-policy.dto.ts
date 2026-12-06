import { PartialType } from '@nestjs/swagger';
import { CreateCancellationPolicyDto } from './create-cancellation-policy.dto.js';

export class UpdateCancellationPolicyDto extends PartialType(
  CreateCancellationPolicyDto,
) {}
