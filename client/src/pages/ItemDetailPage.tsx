import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, errorMessage } from '../api';
import { useAuth } from '../auth';
import ItemFormModal from '../components/ItemFormModal';
import MovementModal from '../components/MovementModal';
import { Badge, ErrorBanner, LoadingBlock } from '../components/ui';
import { Item, Movement } from '../types';

interface ItemDetail extends Item {
  recent_movements: Movement[];
}

function money(v: string | number): string {
  const n = typeof v === 'string' ? Number(v) : v;
  return Number.isFinite(n) ? n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00';
}

export default function ItemDetailPage() {
  const { itemId } = useParams<{ itemId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canManage = user!.role === 'admin' || user!.role === 'manager';

  const [item, setItem] = useState<ItemDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [movementOpen, setMovementOpen] = useState(false);

  const loadedOnce = useRef(false);

  const load = useCallback(() => {
    if (!itemId) return;
    // Full-page loader only on the first load; refreshes keep the current
    // view (and any open modal with its feedback) mounted.
    if (!loadedOnce.current) setLoading(true);
    api
      .get<ItemDetail>(`/api/items/${itemId}`)
      .then((data) => {
        loadedOnce.current = true;
        setItem(data);
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [itemId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingBlock label="Loading product" />;
  if (!item) return <ErrorBanner message={error || 'Product not found'} />;

  const isLow = item.quantity <= item.reorder_level;

  return (
    <>
      <div className="page-head">
        <div>
          <p className="subtitle">
            <Link className="btn-link" to="/items">
              ← Inventory
            </Link>
          </p>
          <h1>
            {item.name} <span className="mono muted">({item.sku})</span>
          </h1>
        </div>
        <div className="row-actions">
          {canManage && (
            <button className="btn btn-primary" onClick={() => setMovementOpen(true)}>
              Record movement
            </button>
          )}
          {canManage && (
            <button
              className="btn btn-ghost"
              onClick={() => {
                setFormOpen(true);
              }}
            >
              Edit product
            </button>
          )}
          <button className="btn btn-ghost" onClick={() => navigate('/items')}>
            Back
          </button>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      <div className="stats-grid" style={{ marginBottom: 18 }}>
        <div className={`stat-card tone-${item.quantity === 0 ? 'danger' : isLow ? 'warning' : 'success'}`}>
          <span className="stat-label">On hand</span>
          <span className="stat-value">
            {item.quantity} {item.unit}
          </span>
          <span className="stat-hint">
            {item.quantity === 0 ? 'Out of stock' : isLow ? `At or below reorder level (${item.reorder_level})` : 'Healthy'}
          </span>
        </div>
        <div className="stat-card tone-info">
          <span className="stat-label">Stock value</span>
          <span className="stat-value">${money(item.stock_value ?? 0)}</span>
          <span className="stat-hint">{money(item.unit_cost)} per {item.unit}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Reorder level</span>
          <span className="stat-value">{item.reorder_level}</span>
          <span className="stat-hint">alert threshold</span>
        </div>
        <div className={`stat-card tone-${item.is_active ? 'default' : 'danger'}`}>
          <span className="stat-label">Status</span>
          <span className="stat-value" style={{ fontSize: '1rem' }}>
            <Badge kind={item.is_active ? 'success' : 'muted'}>{item.is_active ? 'Active' : 'Inactive'}</Badge>
          </span>
          <span className="stat-hint">{item.is_active ? 'Accepts movements' : 'Movements blocked'}</span>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-head">
          <h2>Details</h2>
        </div>
        <div className="detail-list">
          <div>
            <span className="muted">Category</span>
            <strong>{item.category_name}</strong>
          </div>
          <div>
            <span className="muted">Location</span>
            <strong>{item.location || '—'}</strong>
          </div>
          <div>
            <span className="muted">Unit</span>
            <strong>{item.unit}</strong>
          </div>
          <div>
            <span className="muted">Created</span>
            <strong>{item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'}</strong>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <span className="muted">Description</span>
            <strong>{item.description || '—'}</strong>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h2>Recent movements</h2>
          <Link className="btn btn-ghost btn-sm" to={`/movements?itemId=${item.id}`}>
            Full history
          </Link>
        </div>
        {item.recent_movements.length === 0 ? (
          <p className="muted">No stock movements recorded for this product yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Type</th>
                  <th>Δ</th>
                  <th>Before</th>
                  <th>After</th>
                  <th>Reason / note</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {item.recent_movements.map((m) => (
                  <tr key={m.id}>
                    <td>{new Date(m.created_at).toLocaleString()}</td>
                    <td>
                      <Badge kind={m.type === 'receive' ? 'success' : m.type === 'issue' ? 'info' : 'warning'}>{m.type}</Badge>
                    </td>
                    <td className="mono">{m.delta > 0 ? `+${m.delta}` : m.delta}</td>
                    <td className="mono">{m.quantity_before}</td>
                    <td className="mono">{m.quantity_after}</td>
                    <td>
                      {m.reason && <strong>{m.reason} </strong>}
                      {m.note || ''}
                      {!m.reason && !m.note && '—'}
                    </td>
                    <td>{m.performed_by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {formOpen && <ItemFormModal item={item} onClose={() => setFormOpen(false)} onSaved={load} />}
      {movementOpen && (
        <MovementModal presetItem={item} items={[item]} onClose={() => setMovementOpen(false)} onRecorded={load} />
      )}
    </>
  );
}
