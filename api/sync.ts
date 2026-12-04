import { neon } from '@neondatabase/serverless';

interface OrderLike {
  id: string;
  updatedAt?: string;
  createdAt?: string;
}

interface PricelistItemLike {
  id: string;
}

interface SyncRequestBody {
  orders?: OrderLike[];
  dirtyOrderIds?: string[];
  deletedOrderIds?: string[];
  pricelist?: PricelistItemLike[];
  dirtyPricelist?: boolean;
  kitchenChecks?: Record<string, Record<string, boolean>>;
  dirtyKitchenDates?: string[];
  hasLocalUserData?: boolean;
}

interface VercelReq {
  method?: string;
  body?: unknown;
}

interface VercelRes {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => VercelRes;
  json: (data: unknown) => void;
  end: () => void;
}

function getDatabaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL;
}

let schemaInitialized = false;

async function ensureSchema(sql: ReturnType<typeof neon>): Promise<void> {
  if (schemaInitialized) return;

  await sql`
    CREATE TABLE IF NOT EXISTS rinsky_orders (
      id TEXT PRIMARY KEY,
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      deleted BOOLEAN NOT NULL DEFAULT FALSE
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS rinsky_pricelist (
      id TEXT PRIMARY KEY,
      data JSONB NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS rinsky_kitchen_checks (
      date_key TEXT PRIMARY KEY,
      checks JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  schemaInitialized = true;
}

function setCorsHeaders(res: VercelRes): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

export default async function handler(req: VercelReq, res: VercelRes): Promise<void> {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const dbUrl = getDatabaseUrl();
  if (!dbUrl) {
    res.status(200).json({
      configured: false,
      message: 'DATABASE_URL belum dikonfigurasi di Vercel'
    });
    return;
  }

  try {
    const sql = neon(dbUrl);
    await ensureSchema(sql);

    if (req.method === 'GET') {
      const orderRows = (await sql`
        SELECT id, data, updated_at
        FROM rinsky_orders
        WHERE deleted = FALSE
      `) as Array<{ id: string; data: OrderLike; updated_at: string }>;

      const priceRows = (await sql`
        SELECT id, data
        FROM rinsky_pricelist
        ORDER BY sort_order ASC, id ASC
      `) as Array<{ id: string; data: PricelistItemLike }>;

      const checkRows = (await sql`
        SELECT date_key, checks
        FROM rinsky_kitchen_checks
      `) as Array<{ date_key: string; checks: Record<string, boolean> }>;

      const kitchenChecks: Record<string, Record<string, boolean>> = {};
      for (const row of checkRows) {
        kitchenChecks[row.date_key] = row.checks || {};
      }

      res.status(200).json({
        configured: true,
        orders: orderRows.map(r => r.data),
        pricelist: priceRows.map(r => r.data),
        kitchenChecks,
        syncedAt: new Date().toISOString()
      });
      return;
    }

    if (req.method === 'POST') {
      const body: SyncRequestBody =
        typeof req.body === 'string'
          ? (JSON.parse(req.body) as SyncRequestBody)
          : ((req.body || {}) as SyncRequestBody);

      const clientOrders = Array.isArray(body.orders) ? body.orders : [];
      const dirtyOrderSet = new Set(Array.isArray(body.dirtyOrderIds) ? body.dirtyOrderIds : []);
      const deletedIds = Array.isArray(body.deletedOrderIds) ? body.deletedOrderIds : [];
      const clientPricelist = Array.isArray(body.pricelist) ? body.pricelist : [];
      const dirtyPricelist = Boolean(body.dirtyPricelist);
      const clientChecks = body.kitchenChecks || {};
      const dirtyKitchenDates = new Set(
        Array.isArray(body.dirtyKitchenDates) ? body.dirtyKitchenDates : []
      );
      const hasLocalUserData = Boolean(body.hasLocalUserData);

      // 1. Apply deletions first
      for (const delId of deletedIds) {
        if (typeof delId === 'string' && delId.trim()) {
          await sql`
            INSERT INTO rinsky_orders (id, data, updated_at, deleted)
            VALUES (${delId}, ${JSON.stringify({ id: delId })}::jsonb, NOW(), TRUE)
            ON CONFLICT (id) DO UPDATE SET deleted = TRUE, updated_at = NOW()
          `;
        }
      }

      // 2. Check existing cloud order count
      const existingOrderRows = (await sql`
        SELECT id, data, updated_at, deleted
        FROM rinsky_orders
      `) as Array<{ id: string; data: OrderLike; updated_at: string; deleted: boolean }>;

      const existingMap = new Map(existingOrderRows.map(r => [r.id, r]));
      const cloudHasAnyOrders = existingOrderRows.length > 0;

      // Push orders if:
      // - Cloud is empty and client has real user data (initial zero-loss migration), OR
      // - Order ID is explicitly marked dirty by this device
      for (const ord of clientOrders) {
        if (!ord || !ord.id) continue;
        const shouldPush =
          dirtyOrderSet.has(ord.id) || (!cloudHasAnyOrders && hasLocalUserData);

        if (!shouldPush) continue;

        const existing = existingMap.get(ord.id);
        if (existing?.deleted && !dirtyOrderSet.has(ord.id)) {
          continue;
        }

        const stamped = {
          ...ord,
          updatedAt: ord.updatedAt || new Date().toISOString()
        };
        await sql`
          INSERT INTO rinsky_orders (id, data, updated_at, deleted)
          VALUES (${ord.id}, ${JSON.stringify(stamped)}::jsonb, NOW(), FALSE)
          ON CONFLICT (id) DO UPDATE
          SET data = EXCLUDED.data, updated_at = NOW(), deleted = FALSE
        `;
      }

      // 3. Sync pricelist (seed cloud if empty, or upsert when dirtyPricelist is true)
      const existingPriceRows = (await sql`
        SELECT id, data FROM rinsky_pricelist ORDER BY sort_order ASC
      `) as Array<{ id: string; data: PricelistItemLike }>;

      if ((existingPriceRows.length === 0 || dirtyPricelist) && clientPricelist.length > 0) {
        for (let i = 0; i < clientPricelist.length; i++) {
          const item = clientPricelist[i];
          if (!item || !item.id) continue;
          await sql`
            INSERT INTO rinsky_pricelist (id, data, sort_order, updated_at)
            VALUES (${item.id}, ${JSON.stringify(item)}::jsonb, ${i}, NOW())
            ON CONFLICT (id) DO UPDATE
            SET data = EXCLUDED.data, sort_order = EXCLUDED.sort_order, updated_at = NOW()
          `;
        }
      }

      // 4. Sync kitchen checks (seed if cloud empty with user data, or push dirty dates)
      const existingCheckCountRows = (await sql`
        SELECT COUNT(*)::int AS cnt FROM rinsky_kitchen_checks
      `) as Array<{ cnt: number }>;
      const cloudHasChecks = (existingCheckCountRows[0]?.cnt || 0) > 0;

      for (const [dateKey, checks] of Object.entries(clientChecks)) {
        if (!dateKey || !checks) continue;
        if (!dirtyKitchenDates.has(dateKey) && (cloudHasChecks || !hasLocalUserData)) {
          continue;
        }
        await sql`
          INSERT INTO rinsky_kitchen_checks (date_key, checks, updated_at)
          VALUES (${dateKey}, ${JSON.stringify(checks)}::jsonb, NOW())
          ON CONFLICT (date_key) DO UPDATE
          SET checks = EXCLUDED.checks, updated_at = NOW()
        `;
      }

      // 5. Return authoritative cloud state
      const finalOrders = (await sql`
        SELECT data FROM rinsky_orders WHERE deleted = FALSE
      `) as Array<{ data: OrderLike }>;

      const finalPricelist = (await sql`
        SELECT data FROM rinsky_pricelist ORDER BY sort_order ASC, id ASC
      `) as Array<{ data: PricelistItemLike }>;

      const finalChecksRows = (await sql`
        SELECT date_key, checks FROM rinsky_kitchen_checks
      `) as Array<{ date_key: string; checks: Record<string, boolean> }>;

      const finalKitchenChecks: Record<string, Record<string, boolean>> = {};
      for (const row of finalChecksRows) {
        finalKitchenChecks[row.date_key] = row.checks || {};
      }

      res.status(200).json({
        configured: true,
        orders: finalOrders.map(r => r.data),
        pricelist: finalPricelist.map(r => r.data),
        kitchenChecks: finalKitchenChecks,
        syncedAt: new Date().toISOString()
      });
      return;
    }

    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('Sync API error:', err);
    res.status(500).json({
      configured: true,
      error: err instanceof Error ? err.message : 'Database sync failed'
    });
  }
}
