import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../../db/pool';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { validate } from '../../lib/validate';
import { requireAuth } from '../../middleware/auth';

const uuid = z.string().uuid('Invalid id');

const movementSchema = z
  .object({
    itemId: uuid,
    type: z.enum(['receive', 'issue', 'adjustment']),
    quantity: z.number().int().min(1).max(100000000).optional(),
    delta: z.number().int().min(-100000000).max(100000000).optional(),
    reason: z.string().trim().max(120).default(''),
    note: z.string().trim().max(500).default('')
  })
  .superRefine((v, ctx) => {
    if (v.type === 'receive' || v.type === 'issue') {
      if (v.quantity === undefined) {
        ctx.addIssue({ code: 'custom', path: ['quantity'], message: 'quantity is required for receive/issue' });
      }
      if (v.delta !== undefined) {
        ctx.addIssue({ code: 'custom', path: ['delta'], message: 'delta is only used for adjustments' });
      }
    } else {
      if (v.delta === undefined || v.delta === 0) {
        ctx.addIssue({ code: 'custom', path: ['delta'], message: 'a non-zero delta is required for adjustments' });
      }
      if (v.reason.length === 0) {
        ctx.addIssue({ code: 'custom', path: ['reason'], message: 'a reason is required for adjustments' });
      }
      if (v.quantity !== undefined) {
        ctx.addIssue({ code: 'custom', path: ['quantity'], message: 'quantity is not used for adjustments' });
      }
    }
  });

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  itemId: uuid.optional(),
  type: z.enum(['receive', 'issue', 'adjustment']).optional(),
  q: z.string().trim().max(120).optional()
});

export const movementsRouter = Router();

/**
 * Record a stock movement. Runs in a transaction with the item row locked
 * (SELECT ... FOR UPDATE) so concurrent issues cannot oversell stock.
 * Staff, manager and admin may all record movements.
 */
movementsRouter.post('/movements', requireAuth, validate({ body: movementSchema }), async (req, res) => {
  const body = req.body as z.infer<typeof movementSchema>;

  const movement = await withTransaction(async (t) => {
    const item = await t.query<{ quantity: number; is_active: boolean; sku: string }>(
      'SELECT quantity, is_active, sku FROM items WHERE id = $1 FOR UPDATE',
      [body.itemId]
    );
    if (item.rows.length === 0) throw notFound('Item not found');
    const before = item.rows[0].quantity;
    if (!item.rows[0].is_active) throw conflict('This item is inactive and cannot receive movements');

    let delta: number;
    if (body.type === 'receive') {
      delta = body.quantity!;
    } else if (body.type === 'issue') {
      const requested = body.quantity!;
      if (requested > before) {
        throw conflict('Insufficient stock', { available: before, requested });
      }
      delta = -requested;
    } else {
      delta = body.delta!;
      if (before + delta < 0) {
        throw conflict('Adjustment would make stock negative', { available: before, delta });
      }
    }

    const after = before + delta;
    const updated = await t.query('UPDATE items SET quantity = $1, updated_at = now() WHERE id = $2 RETURNING quantity', [
      after,
      body.itemId
    ]);
    if (updated.rowCount === 0) throw notFound('Item not found');

    const inserted = await t.query(
      `INSERT INTO stock_movements (item_id, type, quantity, delta, quantity_before, quantity_after, reason, note, performed_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        body.itemId,
        body.type,
        body.type === 'adjustment' ? Math.abs(delta) : body.quantity!,
        delta,
        before,
        after,
        body.reason,
        body.note,
        req.user!.id
      ]
    );
    return { movement: inserted.rows[0], sku: item.rows[0].sku };
  });

  res.status(201).json({ data: { ...movement.movement, item_sku: movement.sku } });
});

movementsRouter.get('/movements', requireAuth, validate({ query: listQuery }), async (req, res) => {
  const q = req.query as unknown as z.infer<typeof listQuery>;
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (q.itemId) {
    params.push(q.itemId);
    clauses.push(`m.item_id = $${params.length}`);
  }
  if (q.type) {
    params.push(q.type);
    clauses.push(`m.type = $${params.length}`);
  }
  if (q.q) {
    params.push(`%${q.q.toLowerCase()}%`);
    const p = `$${params.length}`;
    clauses.push(`(lower(i.name) LIKE ${p} OR lower(i.sku) LIKE ${p})`);
  }

  const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const total = await query<{ count: number }>(
    `SELECT count(*)::int AS count FROM stock_movements m JOIN items i ON i.id = m.item_id ${whereSql}`,
    [...params]
  );

  params.push(q.pageSize, (q.page - 1) * q.pageSize);
  const rows = await query(
    `SELECT m.id, m.item_id, m.type, m.quantity, m.delta, m.quantity_before, m.quantity_after,
            m.reason, m.note, m.created_at,
            i.sku AS item_sku, i.name AS item_name, u.display_name AS performed_by, u.id AS performed_by_id
       FROM stock_movements m
       JOIN items i ON i.id = m.item_id
       JOIN users u ON u.id = m.performed_by
       ${whereSql}
      ORDER BY m.created_at DESC, m.seq DESC
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  res.json({
    data: rows.rows,
    meta: {
      page: q.page,
      pageSize: q.pageSize,
      total: total.rows[0].count,
      totalPages: Math.max(1, Math.ceil(total.rows[0].count / q.pageSize))
    }
  });
});

movementsRouter.get('/movements/:id', requireAuth, validate({ params: z.object({ id: uuid }) }), async (req, res) => {
  const { id } = req.params as { id: string };
  const result = await query(
    `SELECT m.*, i.sku AS item_sku, i.name AS item_name, u.display_name AS performed_by
       FROM stock_movements m
       JOIN items i ON i.id = m.item_id
       JOIN users u ON u.id = m.performed_by
      WHERE m.id = $1`,
    [id]
  );
  if (result.rows.length === 0) throw notFound('Movement not found');
  res.json({ data: result.rows[0] });
});

// NOTE: movements are intentionally append-only. There is no PATCH/DELETE route:
// the stock audit trail must never be rewritten.
void badRequest;
