import { DashboardQueryDto } from './dashboard-query.dto.js';

/** Admin and Partner dashboards share the same date filters. */
export class AdminDashboardQueryDto extends DashboardQueryDto {}
