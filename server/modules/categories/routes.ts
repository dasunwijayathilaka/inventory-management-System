import { Router } from 'express';
import { z } from 'zod';
import { query } from '../../db/pool';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { validate } from '../../lib/validate';
import { requireAuth, requireRole } from '../../middleware/auth';

const uuid = z.string().uuid('Invalid id');

const categorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).default('')
});

export const categoriesRouter = Router();

/** Any authenticated role can read categories (filters + item forms). */
categoriesRouter.get('/categories', requireAuth, async (_req, res) => {
  const result = await query(
    `SELECT c.id, c.name, c.description, c.created_at,
            (SELECT count(*)::int FROM items i WHERE i.category_id = c.id AND i.is_active) AS item_count
       FROM categories c ORDER BY lower(c.name)`
  );
  res.json({ data: result.rows });
});

categoriesRouter.post(
  '/categories',
  requireRole('admin'),
  validate({ body: categorySchema }),
  async (req, res) => {
    const body = req.body as z.infer<typeof categorySchema>;
    try {
      const result = await query(
        `INSERT INTO categories (name, description, created_by) VALUES ($1, $2, $3)
         RETURNING id, name, description, created_at`,
        [body.name, body.description, req.user!.id]
      );
      res.status(201).json({ data: result.rows[0] });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw conflict('A category with that name already exists');
      throw error;
    }
  }
);

categoriesRouter.patch(
  '/categories/:id',
  requireRole('admin'),
  validate({
    params: z.object({ id: uuid }),
    body: categorySchema.partial().refine((v) => Object.keys(v).length > 0, { message: 'No fields to update' })
  }),
  async (req, res) => {
    const { id } = req.params as { id: string };
    const body = req.body as Partial<z.infer<typeof categorySchema>>;
    const set: string[] = [];
    const params: unknown[] = [];
    if (body.name !== undefined) { params.push(body.name); set.push(`name = $${params.length}`); }
    if (body.description !== undefined) { params.push(body.description); set.push(`description = $${params.length}`); }
    if (set.length === 0) throw badRequest('No fields to update');
    params.push(id);
    try {
      const result = await query(
        `UPDATE categories SET ${set.join(', ')}, updated_at = now() WHERE id = $${params.length}
         RETURNING id, name, description, updated_at`,
        params
      );
      if (result.rows.length === 0) throw notFound('Category not found');
      res.json({ data: result.rows[0] });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw conflict('A category with that name already exists');
      throw error;
    }
  }
);

categoriesRouter.delete(
  '/categories/:id',
  requireRole('admin'),
  validate({ params: z.object({ id: uuid }) }),
  async (req, res) => {
    const { id } = req.params as { id: string };
    const items = await query<{ count: number }>(
      'SELECT count(*)::int AS count FROM items WHERE category_id = $1',
      [id]
    );
    if (items.rows[0].count > 0) {
      throw conflict('Category still has items', { itemCount: items.rows[0].count });
    }
    const result = await query('DELETE FROM categories WHERE id = $1 RETURNING id', [id]);
    if (result.rows.length === 0) throw notFound('Category not found');
    res.json({ data: { id, deleted: true } });
  }
);
