-- Movements created inside one transaction share the same now() timestamp, so
-- ordering by (created_at, id) was ambiguous. A bigserial gives a deterministic,
-- monotonic insertion order for the audit trail.
ALTER TABLE stock_movements ADD COLUMN seq bigint GENERATED ALWAYS AS IDENTITY;
CREATE UNIQUE INDEX movements_seq_unique ON stock_movements (seq);
