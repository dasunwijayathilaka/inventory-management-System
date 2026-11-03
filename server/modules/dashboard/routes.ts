import { Router } from 'express';
import { query } from '../../db/pool';
import { requireAuth } from '../../middleware/auth';

export const dashboardRouter = Router();

dashboardRouter.get('/dashboard', requireAuth, async (_req, res) => {
  const [totals, byCategory, lowStock, recent] = await Promise.all([
    query<{
      items: number;
      categories: number;
      stock_value: number;
      low_stock: number;
      out_of_stock: number;
      movements_today: number;
    }>(
      `SELECT (SELECT count(*)::int FROM items WHERE is_active) AS items,
              (SELECT count(*)::int FROM categories) AS categories,
              (SELECT COALESCE(sum(quantity * unit_cost), 0)::numeric(14,2) FROM items WHERE is_active) AS stock_value,
              (SELECT count(*)::int FROM items WHERE is_active AND quantity <= reorder_level AND quantity > 0) AS low_stock,
              (SELECT count(*)::int FROM items WHERE is_active AND quantity = 0) AS out_of_stock,
              (SELECT count(*)::int FROM stock_movements WHERE created_at >= date_trunc('day', now())) AS movements_today`
    ),
    query<{ id: string; name: string; item_count: number; stock_value: number }>(
      `SELECT c.id, c.name,
              count(i.id) FILTER (WHERE i.is_active)::int AS item_count,
              COALESCE(sum(i.quantity * i.unit_cost) FILTER (WHERE i.is_active), 0)::numeric(14,2) AS stock_value
         FROM categories c LEFT JOIN items i ON i.category_id = c.id
        GROUP BY c.id, c.name ORDER BY lower(c.name)`
    ),
    query<{ id: string; sku: string; name: string; quantity: number; reorder_level: number; unit: string; category_name: string }>(
      `SELECT i.id, i.sku, i.name, i.quantity, i.reorder_level, i.unit, c.name AS category_name
         FROM items i JOIN categories c ON c.id = i.category_id
        WHERE i.is_active AND i.quantity <= i.reorder_level
        ORDER BY (i.quantity - i.reorder_level), lower(i.name) LIMIT 8`
    ),
    query(
      `SELECT m.id, m.type, m.quantity, m.delta, m.quantity_after, m.created_at,
              i.sku AS item_sku, i.name AS item_name, u.display_name AS performed_by
         FROM stock_movements m
         JOIN items i ON i.id = m.item_id
         JOIN users u ON u.id = m.performed_by
        ORDER BY m.created_at DESC, m.seq DESC LIMIT 8`
    )
  ]);

  res.json({
    data: {
      totals: totals.rows[0],
      byCategory: byCategory.rows,
      lowStock: lowStock.rows,
      recentMovements: recent.rows
    }
  });
});
