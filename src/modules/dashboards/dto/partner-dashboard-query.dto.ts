import { DashboardQueryDto } from './dashboard-query.dto.js';

/** Partner ownership comes from the JWT; no ownership IDs are accepted. */
export class PartnerDashboardQueryDto extends DashboardQueryDto {}
