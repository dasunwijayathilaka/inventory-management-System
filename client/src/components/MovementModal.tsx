import { useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api';
import { Item, Movement, MovementType } from '../types';
import { ErrorBanner, Field, Modal, SuccessBanner } from './ui';

interface Props {
  /** Pre-selected item (item detail page) or null (pick from the movements page). */
  presetItem?: Item | null;
  items: Item[];
  onClose: () => void;
  onRecorded: (movement: Movement) => void;
}

export default function MovementModal({ presetItem, items, onClose, onRecorded }: Props) {
  const [itemId, setItemId] = useState(presetItem?.id ?? '');
  const [type, setType] = useState<MovementType>('receive');
  const [quantity, setQuantity] = useState('1');
  const [delta, setDelta] = useState('1');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  const selected = presetItem ?? items.find((i) => i.id === itemId) ?? null;

  useEffect(() => {
    if (!presetItem && !itemId && items.length > 0) setItemId(items[0].id);
  }, [items, presetItem, itemId]);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    const payload: Record<string, unknown> = { itemId: presetItem ? presetItem.id : itemId, type, note: note.trim() };
    if (type === 'adjustment') {
      payload.delta = Number(delta);
      payload.reason = reason.trim();
    } else {
      payload.quantity = Number(quantity);
    }
    try {
      const movement = await api.post<Movement>('/api/movements', payload);
      setSuccess(
        `${type === 'receive' ? 'Received' : type === 'issue' ? 'Issued' : 'Adjusted'} — ${movement.item_sku ?? ''} now has ${movement.quantity_after} on hand.`
      );
      setNote('');
      setReason('');
      onRecorded(movement);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Record stock movement" onClose={onClose} wide>
      <ErrorBanner message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />
      <form onSubmit={onSubmit} noValidate>
        <div className="form-grid">
          <Field label="Product" htmlFor="mov-item" required>
            {presetItem ? (
              <input id="mov-item" value={`${presetItem.sku} — ${presetItem.name}`} disabled />
            ) : (
              <select id="mov-item" value={itemId} onChange={(e) => setItemId(e.target.value)} required>
                <option value="">Choose a product…</option>
                {items
                  .filter((i) => i.is_active)
                  .map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.sku} — {i.name} ({i.quantity} {i.unit})
                    </option>
                  ))}
              </select>
            )}
          </Field>
          <Field label="Type" htmlFor="mov-type" required>
            <select id="mov-type" value={type} onChange={(e) => setType(e.target.value as MovementType)}>
              <option value="receive">Receive (stock in)</option>
              <option value="issue">Issue (stock out)</option>
              <option value="adjustment">Adjustment (count correction)</option>
            </select>
          </Field>
          {type !== 'adjustment' ? (
            <Field
              label="Quantity"
              htmlFor="mov-qty"
              required
              hint={type === 'issue' && selected ? `On hand: ${selected.quantity} ${selected.unit}` : undefined}
            >
              <input id="mov-qty" type="number" min={1} step={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
            </Field>
          ) : (
            <>
              <Field label="Delta" htmlFor="mov-delta" required hint={`Use a negative value to write stock down. On hand: ${selected ? selected.quantity : '—'}`}>
                <input id="mov-delta" type="number" step={1} inputMode="numeric" value={delta} onChange={(e) => setDelta(e.target.value)} required />
              </Field>
              <Field label="Reason" htmlFor="mov-reason" required hint="Required for adjustments">
                <input id="mov-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={120} required />
              </Field>
            </>
          )}
        </div>
        <Field label="Note" htmlFor="mov-note">
          <textarea id="mov-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        </Field>
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            {success ? 'Close' : 'Cancel'}
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || (!presetItem && !itemId)}>
            {busy ? 'Recording…' : 'Record movement'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
