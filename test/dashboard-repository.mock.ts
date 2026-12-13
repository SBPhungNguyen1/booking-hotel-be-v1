import { vi } from 'vitest';

export interface QueryRecord {
  alias: string;
  selects: string[];
  joins: string[];
  wheres: string[];
  groups: string[];
  orders: string[];
  params: Record<string, unknown>;
  limit?: number;
  terminal?: 'rawMany' | 'rawOne' | 'count';
}

export type QueryRouter = (query: QueryRecord) => unknown;

export interface MockRepository {
  createQueryBuilder: ReturnType<typeof vi.fn>;
  count: ReturnType<typeof vi.fn>;
  find: ReturnType<typeof vi.fn>;
  findOne: ReturnType<typeof vi.fn>;
  queries: QueryRecord[];
}

/**
 * Builds a repository double whose QueryBuilder records every call. The
 * router receives the recorded query and returns the rows (or the count) that
 * PostgreSQL would produce, so tests can assert both shaping and SQL filters.
 */
export function createMockRepository(
  router: QueryRouter = () => undefined,
): MockRepository {
  const queries: QueryRecord[] = [];

  const createQueryBuilder = vi.fn((alias: string) => {
    const record: QueryRecord = {
      alias,
      selects: [],
      joins: [],
      wheres: [],
      groups: [],
      orders: [],
      params: {},
    };
    queries.push(record);

    const qb: Record<string, unknown> = {};
    const chain = (method: string) =>
      vi.fn((...args: unknown[]) => {
        if (method === 'select' || method === 'addSelect') {
          record.selects.push(String(args[0]));
        }
        if (method === 'innerJoin' || method === 'leftJoin') {
          record.joins.push(args.map(String).join(' | '));
        }
        if (method === 'where' || method === 'andWhere') {
          record.wheres.push(String(args[0]));
          if (args[1] && typeof args[1] === 'object') {
            Object.assign(record.params, args[1]);
          }
        }
        if (method === 'groupBy' || method === 'addGroupBy') {
          record.groups.push(String(args[0]));
        }
        if (method === 'orderBy' || method === 'addOrderBy') {
          record.orders.push(args.map(String).join(' '));
        }
        if (method === 'setParameter') {
          record.params[String(args[0])] = args[1];
        }
        if (method === 'setParameters' && args[0] && typeof args[0] === 'object') {
          Object.assign(record.params, args[0]);
        }
        if (method === 'limit') {
          record.limit = Number(args[0]);
        }
        return qb;
      });

    for (const method of [
      'select',
      'addSelect',
      'where',
      'andWhere',
      'innerJoin',
      'leftJoin',
      'groupBy',
      'addGroupBy',
      'orderBy',
      'addOrderBy',
      'setParameter',
      'setParameters',
      'limit',
      'offset',
      'skip',
      'take',
    ]) {
      qb[method] = chain(method);
    }

    qb.getRawMany = vi.fn(async () => {
      record.terminal = 'rawMany';
      const result = router(record);
      return Array.isArray(result) ? result : [];
    });
    qb.getRawOne = vi.fn(async () => {
      record.terminal = 'rawOne';
      return router(record);
    });
    qb.getCount = vi.fn(async () => {
      record.terminal = 'count';
      const result = router(record);
      return typeof result === 'number' ? result : 0;
    });
    qb.getMany = vi.fn(async () => {
      record.terminal = 'rawMany';
      const result = router(record);
      return Array.isArray(result) ? result : [];
    });

    return qb;
  });

  return {
    createQueryBuilder,
    count: vi.fn(async () => {
      const result = router({
        alias: 'count',
        selects: [],
        joins: [],
        wheres: [],
        groups: [],
        orders: [],
        params: {},
      });
      return typeof result === 'number' ? result : 0;
    }),
    find: vi.fn(async () => {
      const result = router({
        alias: 'find',
        selects: [],
        joins: [],
        wheres: [],
        groups: [],
        orders: [],
        params: {},
      });
      return Array.isArray(result) ? result : [];
    }),
    findOne: vi.fn(async () => router({
      alias: 'findOne',
      selects: [],
      joins: [],
      wheres: [],
      groups: [],
      orders: [],
      params: {},
    })),
    queries,
  };
}

export function hasSelect(query: QueryRecord, fragment: string): boolean {
  return query.selects.some((select) => select.includes(fragment));
}

export function hasWhere(query: QueryRecord, fragment: string): boolean {
  return query.wheres.some((where) => where.includes(fragment));
}
