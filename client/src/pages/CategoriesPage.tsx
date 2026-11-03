import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api';
import { useAuth } from '../auth';
import { ConfirmDialog, EmptyState, ErrorBanner, Field, LoadingBlock, Modal, SuccessBanner } from '../components/ui';
import { Category } from '../types';

export default function CategoriesPage() {
  const { user } = useAuth();
  const isAdmin = user!.role === 'admin';
  const [rows, setRows] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [editing, setEditing] = useState<Category | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    api
      .get<Category[]>('/api/categories')
      .then(setRows)
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api.delete(`/api/categories/${deleting.id}`);
      setSuccess(`Category "${deleting.name}" deleted.`);
      setDeleting(null);
      load();
    } catch (err) {
      setError(errorMessage(err));
      setDeleting(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="card empty-state">
        <h2>Admins only</h2>
        <p>Category management is restricted to administrators. Ask an admin to change categories for you.</p>
      </div>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Categories</h1>
          <p className="subtitle">Organise products into categories; deletion is blocked while items still use one.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setCreating(true)}>
          New category
        </button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      <div className="card">
        {loading ? (
          <LoadingBlock label="Loading categories" />
        ) : rows.length === 0 ? (
          <EmptyState title="No categories yet" hint="Create your first category to start organising products." />
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Description</th>
                  <th>Items</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td className="cell-title">{c.name}</td>
                    <td>{c.description || '—'}</td>
                    <td className="mono">{c.item_count ?? 0}</td>
                    <td>
                      <div className="row-actions">
                        <button className="btn btn-ghost btn-sm" onClick={() => setEditing(c)}>
                          Edit
                        </button>
                        <button className="btn btn-danger btn-sm" onClick={() => setDeleting(c)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {(creating || editing) && (
        <CategoryModal
          category={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={(message) => {
            setSuccess(message);
            setCreating(false);
            setEditing(null);
            load();
          }}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title="Delete category?"
          message={
            <>
              Delete <strong>{deleting.name}</strong>? This is blocked automatically while{' '}
              {(deleting.item_count ?? 0) > 0 ? 'it still has products' : 'any product references it'}.
            </>
          }
          confirmLabel="Delete"
          busy={deleteBusy}
          onConfirm={() => void onDelete()}
          onCancel={() => setDeleting(null)}
        />
      )}
    </>
  );
}

function CategoryModal({
  category,
  onClose,
  onSaved
}: {
  category: Category | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [name, setName] = useState(category?.name ?? '');
  const [description, setDescription] = useState(category?.description ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (category) {
        await api.patch(`/api/categories/${category.id}`, { name: name.trim(), description: description.trim() });
        onSaved('Category updated.');
      } else {
        await api.post('/api/categories', { name: name.trim(), description: description.trim() });
        onSaved('Category created.');
      }
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={category ? 'Edit category' : 'New category'} onClose={onClose}>
      <ErrorBanner message={error} onDismiss={() => setError('')} />
      <form onSubmit={onSubmit} noValidate>
        <Field label="Name" htmlFor="cat-name" required>
          <input id="cat-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
        </Field>
        <Field label="Description" htmlFor="cat-desc">
          <textarea id="cat-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
        </Field>
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : category ? 'Save changes' : 'Create category'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
