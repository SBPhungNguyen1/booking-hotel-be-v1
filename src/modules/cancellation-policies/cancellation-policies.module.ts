import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CancellationPolicyRuleEntity } from '../cancellation-policy-rules/entities/cancellation-policy-rule.entity.js';
import { CancellationPoliciesController } from './cancellation-policies.controller.js';
import { CancellationPoliciesService } from './cancellation-policies.service.js';
import { CancellationPolicyEntity } from './entities/cancellation-policy.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      CancellationPolicyEntity,
      CancellationPolicyRuleEntity,
    ]),
  ],
  controllers: [CancellationPoliciesController],
  providers: [CancellationPoliciesService],
  exports: [CancellationPoliciesService],
})
export class CancellationPoliciesModule {}
