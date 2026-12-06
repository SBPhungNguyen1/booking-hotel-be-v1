import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CancellationPoliciesModule } from '../cancellation-policies/cancellation-policies.module.js';
import { CancellationPolicyRulesController } from './cancellation-policy-rules.controller.js';
import { CancellationPolicyRulesService } from './cancellation-policy-rules.service.js';
import { CancellationPolicyRuleEntity } from './entities/cancellation-policy-rule.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([CancellationPolicyRuleEntity]),
    CancellationPoliciesModule,
  ],
  controllers: [CancellationPolicyRulesController],
  providers: [CancellationPolicyRulesService],
})
export class CancellationPolicyRulesModule {}
