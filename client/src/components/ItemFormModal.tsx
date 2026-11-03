import { useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api';
import { Category, Item } from '../types';
import { ErrorBanner, Field, Modal } from './ui';

interface Props {
  item: Item | null;
  onClose: () => void;
  onSaved: () => void;
}

export default function ItemFormModal({ item, onClose, onSaved }: Props) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [sku, setSku] = useState(item?.sku ?? '');
  const [name, setName] = useState(item?.name ?? '');
  const [categoryId, setCategoryId] = useState(item?.category_id ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [unit, setUnit] = useState(item?.unit ?? 'unit');
  const [reorderLevel, setReorderLevel] = useState(String(item?.reorder_level ?? 0));
  const [unitCost, setUnitCost] = useState(String(item ? Number(item.unit_cost) : 0));
  const [location, setLocation] = useState(item?.location ?? '');
  const [isActive, setIsActive] = useState(item?.is_active ?? true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<Category[]>('/api/categories').then(setCategories).catch(() => setCategories([]));
  }, []);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const payload = {
      sku: sku.trim(),
      name: name.trim(),
      categoryId,
      description: description.trim(),
      unit: unit.trim(),
      reorderLevel: Number(reorderLevel),
      unitCost: Number(unitCost),
      location: location.trim(),
      isActive
    };
    try {
      if (item) {
        await api.patch(`/api/items/${item.id}`, payload);
      } else {
        await api.post('/api/items', payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={item ? `Edit ${item.name}` : 'New product'} onClose={onClose} wide>
      <ErrorBanner message={error} onDismiss={() => setError('')} />
      <form onSubmit={onSubmit} noValidate>
        <div className="form-grid">
          <Field label="SKU" htmlFor="sku" required hint="Unique, e.g. SKU-1001">
            <input id="sku" value={sku} onChange={(e) => setSku(e.target.value)} required maxLength={40} />
          </Field>
          <Field label="Name" htmlFor="name" required>
            <input id="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={160} />
          </Field>
          <Field label="Category" htmlFor="category" required>
            <select id="category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required>
              <option value="">Choose a category…</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Unit" htmlFor="unit" required hint="e.g. box, kg, unit">
            <input id="unit" value={unit} onChange={(e) => setUnit(e.target.value)} required maxLength={24} />
          </Field>
          <Field label="Reorder level" htmlFor="reorder" hint="Low stock alert threshold">
            <input id="reorder" type="number" min={0} step={1} value={reorderLevel} onChange={(e) => setReorderLevel(e.target.value)} />
          </Field>
          <Field label="Unit cost" htmlFor="cost" hint="Used for stock valuation">
            <input id="cost" type="number" min={0} step="0.01" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} />
          </Field>
          <Field label="Location" htmlFor="location" hint="Shelf or warehouse">
            <input id="location" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={120} />
          </Field>
          <Field label="Status" htmlFor="status">
            <select id="status" value={isActive ? 'active' : 'inactive'} onChange={(e) => setIsActive(e.target.value === 'active')}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </Field>
        </div>
        <Field label="Description" htmlFor="description">
          <textarea id="description" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
        </Field>
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : item ? 'Save changes' : 'Create product'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
