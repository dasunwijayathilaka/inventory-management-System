import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, errorMessage, PageMeta } from '../api';
import { useAuth } from '../auth';
import MovementModal from '../components/MovementModal';
import { Badge, EmptyState, ErrorBanner, LoadingBlock, Pagination } from '../components/ui';
import { Item, Movement } from '../types';

const EMPTY_META: PageMeta = { page: 1, pageSize: 20, total: 0, totalPages: 1 };

export default function MovementsPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState<Movement[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [meta, setMeta] = useState<PageMeta>(EMPTY_META);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const q = params.get('q') ?? '';
  const type = params.get('type') ?? '';
  const itemId = params.get('itemId') ?? '';
  const page = Number(params.get('page') ?? '1');

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  };

  const load = useCallback(() => {
    setLoading(true);
    const query = new URLSearchParams({ page: String(page), pageSize: '20' });
    if (q) query.set('q', q);
    if (type) query.set('type', type);
    if (itemId) query.set('itemId', itemId);
    api
      .list<Movement>(`/api/movements?${query.toString()}`)
      .then((res) => {
        setRows(res.data);
        setMeta(res.meta);
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [page, q, type, itemId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api
      .list<Item>('/api/items?pageSize=100&status=active')
      .then((res) => setItems(res.data))
      .catch(() => setItems([]));
  }, []);

  const presetItem = items.find((i) => i.id === itemId) ?? null;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Stock movements</h1>
          <p className="subtitle">
            Immutable audit trail of every receipt, issue and adjustment · {meta.total} record{meta.total === 1 ? '' : 's'}.
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => setModalOpen(true)}>
          Record movement
        </button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      <div className="card">
        <div className="filters">
          <div className="field search">
            <label htmlFor="m-q">Search</label>
            <input id="m-q" value={q} placeholder="Product name or SKU…" onChange={(e) => setParam('q', e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="m-type">Type</label>
            <select id="m-type" value={type} onChange={(e) => setParam('type', e.target.value)}>
              <option value="">All types</option>
              <option value="receive">Receive (in)</option>
              <option value="issue">Issue (out)</option>
              <option value="adjustment">Adjustment</option>
            </select>
          </div>
          {itemId && (
            <div className="field">
              <label>Filtered product</label>
              <Link className="btn btn-ghost btn-sm" to="/movements">
                Clear product filter
              </Link>
            </div>
          )}
        </div>

        {loading ? (
          <LoadingBlock label="Loading movements" />
        ) : rows.length === 0 ? (
          <EmptyState title="No movements match these filters" hint="Record a receipt, issue or adjustment to start the audit trail." />
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Product</th>
                  <th>Type</th>
                  <th>Qty</th>
                  <th>Δ</th>
                  <th>Before → After</th>
                  <th>Reason / note</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => (
                  <tr key={m.id}>
                    <td>{new Date(m.created_at).toLocaleString()}</td>
                    <td className="cell-title">
                      <Link className="btn-link" to={`/items/${m.item_id}`}>
                        {m.item_name}
                      </Link>
                      <div className="cell-sub mono">{m.item_sku}</div>
                    </td>
                    <td>
                      <Badge kind={m.type === 'receive' ? 'success' : m.type === 'issue' ? 'info' : 'warning'}>{m.type}</Badge>
                    </td>
                    <td className="mono">{m.quantity ?? '—'}</td>
                    <td className="mono">{m.delta > 0 ? `+${m.delta}` : m.delta}</td>
                    <td className="mono">
                      {m.quantity_before} → {m.quantity_after}
                    </td>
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

        <Pagination meta={meta} onChange={(p) => setParam('page', String(p))} />
      </div>

      {modalOpen && (
        <MovementModal
          presetItem={presetItem}
          items={items}
          onClose={() => setModalOpen(false)}
          onRecorded={(_m: Movement) => load()}
        />
      )}
    </>
  );
}
