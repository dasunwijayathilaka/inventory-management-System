import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../api';
import { useAuth } from '../auth';
import { DonutChart } from '../components/charts';
import { ErrorBanner, LoadingBlock, StatCard, Badge } from '../components/ui';
import { DashboardData } from '../types';

const COLORS = ['#4f7cff', '#16a34a', '#f59e0b', '#dc2626', '#8b5cf6', '#0891b2', '#db2777', '#65a30d'];

function money(value: string | number): string {
  const n = typeof value === 'string' ? Number(value) : value;
  return Number.isFinite(n) ? n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00';
}

export default function HomePage() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<DashboardData>('/api/dashboard')
      .then(setData)
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingBlock label="Loading dashboard" />;
  if (error) return <ErrorBanner message={error} />;
  if (!data) return <ErrorBanner message="No dashboard data" />;

  const canManage = user!.role === 'admin' || user!.role === 'manager';

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Inventory overview</h1>
          <p className="subtitle">Stock levels, valuation and recent activity at a glance.</p>
        </div>
        <Link className="btn btn-primary" to="/items">
          Manage inventory
        </Link>
      </div>

      <div className="stats-grid" style={{ marginBottom: 18 }}>
        <StatCard label="Active products" value={data.totals.items} hint={`${data.totals.categories} categories`} />
        <StatCard label="Stock value" value={`$${money(data.totals.stock_value)}`} tone="info" hint="quantity × unit cost" />
        <StatCard
          label="Low stock"
          value={data.totals.low_stock}
          tone={data.totals.low_stock > 0 ? 'warning' : 'success'}
          hint="at or below reorder level"
        />
        <StatCard
          label="Out of stock"
          value={data.totals.out_of_stock}
          tone={data.totals.out_of_stock > 0 ? 'danger' : 'success'}
          hint="quantity is zero"
        />
        <StatCard label="Movements today" value={data.totals.movements_today} tone="info" hint="received, issued, adjusted" />
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="card-head">
            <h2>Stock value by category</h2>
          </div>
          {data.byCategory.length === 0 ? (
            <p className="muted">No categories yet.</p>
          ) : (
            <DonutChart
              slices={data.byCategory.map((c, i) => ({
                label: c.name,
                value: Number(c.stock_value) || 0,
                color: COLORS[i % COLORS.length]
              }))}
              centerLabel={`$${money(data.totals.stock_value)}`}
            />
          )}
        </div>

        <div className="card">
          <div className="card-head">
            <h2>Low stock alerts</h2>
            <Link className="btn btn-ghost btn-sm" to="/items?stock=low">
              View all
            </Link>
          </div>
          {data.lowStock.length === 0 ? (
            <p className="muted">Every active item is above its reorder level. 🎉</p>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Product</th>
                    <th>On hand</th>
                    <th>Reorder at</th>
                  </tr>
                </thead>
                <tbody>
                  {data.lowStock.map((item) => (
                    <tr key={item.id}>
                      <td className="mono">{item.sku}</td>
                      <td>
                        <Link className="btn-link" to={`/items/${item.id}`}>
                          {item.name}
                        </Link>
                      </td>
                      <td>
                        <Badge kind={item.quantity === 0 ? 'danger' : 'warning'}>
                          {item.quantity} {item.unit}
                        </Badge>
                      </td>
                      <td>{item.reorder_level}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <div className="card-head">
          <h2>Recent stock movements</h2>
          <Link className="btn btn-ghost btn-sm" to="/movements">
            Full history
          </Link>
        </div>
        {data.recentMovements.length === 0 ? (
          <p className="muted">No movements recorded yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Type</th>
                  <th>Product</th>
                  <th>Change</th>
                  <th>Result</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {data.recentMovements.map((m) => (
                  <tr key={m.id}>
                    <td>{new Date(m.created_at).toLocaleString()}</td>
                    <td>
                      <Badge kind={m.type === 'receive' ? 'success' : m.type === 'issue' ? 'info' : 'warning'}>{m.type}</Badge>
                    </td>
                    <td className="cell-title">
                      {m.item_name} <span className="cell-sub mono">{m.item_sku}</span>
                    </td>
                    <td className="mono">
                      {m.delta > 0 ? `+${m.delta}` : m.delta}
                    </td>
                    <td className="mono">{m.quantity_after}</td>
                    <td>{m.performed_by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {canManage && (
          <div className="form-actions">
            <Link className="btn btn-primary" to="/movements">
              Record a movement
            </Link>
          </div>
        )}
      </div>
    </>
  );
}
