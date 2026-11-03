import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, errorMessage, PageMeta } from '../api';
import { useAuth } from '../auth';
import ItemFormModal from '../components/ItemFormModal';
import MovementModal from '../components/MovementModal';
import { Badge, ConfirmDialog, EmptyState, ErrorBanner, LoadingBlock, Pagination } from '../components/ui';
import { Category, Item, Movement } from '../types';

interface ItemRow extends Item {
  is_low: boolean;
  is_out: boolean;
  stock_value: string | number;
}

const EMPTY_META: PageMeta = { page: 1, pageSize: 20, total: 0, totalPages: 1 };

export default function ItemsPage() {
  const { user } = useAuth();
  const canManageItems = user!.role === 'admin' || user!.role === 'manager';
  const canDelete = user!.role === 'admin';

  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState<ItemRow[]>([]);
  const [meta, setMeta] = useState<PageMeta>(EMPTY_META);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const [movementItem, setMovementItem] = useState<Item | null>(null);
  const [deleting, setDeleting] = useState<Item | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const q = params.get('q') ?? '';
  const categoryId = params.get('categoryId') ?? '';
  const stock = params.get('stock') ?? 'all';
  const status = params.get('status') ?? 'all';
  const page = Number(params.get('page') ?? '1');

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value && value !== 'all') next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  };

  const load = useCallback(() => {
    setLoading(true);
    const query = new URLSearchParams({
      page: String(page),
      pageSize: '20',
      stock,
      status
    });
    if (q) query.set('q', q);
    if (categoryId) query.set('categoryId', categoryId);
    api
      .list<ItemRow>(`/api/items?${query.toString()}`)
      .then((res) => {
        setRows(res.data);
        setMeta(res.meta);
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [page, q, categoryId, stock, status]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api.get<Category[]>('/api/categories').then(setCategories).catch(() => undefined);
  }, []);

  const onDeleted = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api.delete(`/api/items/${deleting.id}`);
      setDeleting(null);
      load();
    } catch (err) {
      setError(errorMessage(err));
      setDeleting(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Inventory</h1>
          <p className="subtitle">
            {meta.total} product{meta.total === 1 ? '' : 's'} in view · search by name, SKU or location.
          </p>
        </div>
        {canManageItems && (
          <button
            className="btn btn-primary"
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            New product
          </button>
        )}
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      <div className="card">
        <div className="filters">
          <div className="field search">
            <label htmlFor="f-q">Search</label>
            <input
              id="f-q"
              value={q}
              placeholder="Name, SKU or location…"
              onChange={(e) => setParam('q', e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="f-cat">Category</label>
            <select id="f-cat" value={categoryId} onChange={(e) => setParam('categoryId', e.target.value)}>
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="f-stock">Stock</label>
            <select id="f-stock" value={stock} onChange={(e) => setParam('stock', e.target.value)}>
              <option value="all">Any level</option>
              <option value="low">Low stock</option>
              <option value="out">Out of stock</option>
              <option value="ok">Healthy</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="f-status">Status</label>
            <select id="f-status" value={status} onChange={(e) => setParam('status', e.target.value)}>
              <option value="all">All</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </div>

        {loading ? (
          <LoadingBlock label="Loading products" />
        ) : rows.length === 0 ? (
          <EmptyState
            title="No products match these filters"
            hint="Clear the filters or create your first product."
            action={
              canManageItems ? (
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    setEditing(null);
                    setFormOpen(true);
                  }}
                >
                  New product
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Product</th>
                  <th>Category</th>
                  <th>On hand</th>
                  <th>Value</th>
                  <th>Status</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => (
                  <tr key={item.id}>
                    <td className="mono">{item.sku}</td>
                    <td className="cell-title">
                      <Link className="btn-link" to={`/items/${item.id}`}>
                        {item.name}
                      </Link>
                      {item.location && <div className="cell-sub">{item.location}</div>}
                    </td>
                    <td>{item.category_name}</td>
                    <td>
                      <span className="mono">
                        {item.quantity} {item.unit}
                      </span>{' '}
                      {item.is_out ? (
                        <Badge kind="danger">out</Badge>
                      ) : item.is_low ? (
                        <Badge kind="warning">low</Badge>
                      ) : null}
                    </td>
                    <td className="mono">{Number(item.stock_value).toFixed(2)}</td>
                    <td>
                      <Badge kind={item.is_active ? 'success' : 'muted'}>{item.is_active ? 'active' : 'inactive'}</Badge>
                    </td>
                    <td>
                      <div className="row-actions">
                        {canManageItems && (
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => {
                              setMovementItem(item);
                            }}
                          >
                            Move stock
                          </button>
                        )}
                        {canManageItems && (
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => {
                              setEditing(item);
                              setFormOpen(true);
                            }}
                          >
                            Edit
                          </button>
                        )}
                        {canDelete && (
                          <button className="btn btn-danger btn-sm" onClick={() => setDeleting(item)}>
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination meta={meta} onChange={(p) => setParam('page', String(p))} />
      </div>

      {formOpen && (
        <ItemFormModal
          item={editing}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            load();
          }}
        />
      )}

      {movementItem && (
        <MovementModal
          presetItem={movementItem}
          items={rows}
          onClose={() => setMovementItem(null)}
          onRecorded={(_m: Movement) => load()}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title="Delete product?"
          message={
            <>
              <strong>{deleting.name}</strong> will be removed if it has no stock history. Items with movements are
              deactivated instead so the audit trail stays intact.
            </>
          }
          confirmLabel="Delete"
          busy={deleteBusy}
          onConfirm={() => void onDeleted()}
          onCancel={() => setDeleting(null)}
        />
      )}
    </>
  );
}
