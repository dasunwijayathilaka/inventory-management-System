-- Inventory Management System: initial schema

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL,
  password_hash text NOT NULL,
  display_name  text NOT NULL,
  role          text NOT NULL DEFAULT 'staff' CHECK (role IN ('admin','manager','staff')),
  is_active     boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_format CHECK (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  CONSTRAINT users_name_len CHECK (char_length(display_name) BETWEEN 2 AND 120),
  CONSTRAINT users_password_hash_len CHECK (char_length(password_hash) >= 60)
);
CREATE UNIQUE INDEX users_email_unique ON users (lower(email));

CREATE TABLE sessions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   text NOT NULL UNIQUE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expiry_idx ON sessions (expires_at);

CREATE TABLE categories (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  description text NOT NULL DEFAULT '',
  created_by  uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT categories_name_len CHECK (char_length(name) BETWEEN 2 AND 80),
  CONSTRAINT categories_desc_len CHECK (char_length(description) <= 500)
);
CREATE UNIQUE INDEX categories_name_unique ON categories (lower(name));

CREATE TABLE items (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku           text NOT NULL,
  name          text NOT NULL,
  category_id   uuid NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  description   text NOT NULL DEFAULT '',
  unit          text NOT NULL DEFAULT 'unit',
  quantity      integer NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  reorder_level integer NOT NULL DEFAULT 0 CHECK (reorder_level BETWEEN 0 AND 1000000),
  unit_cost     numeric(12,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  location      text NOT NULL DEFAULT '',
  is_active     boolean NOT NULL DEFAULT true,
  created_by    uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT items_sku_format CHECK (sku ~ '^[A-Z0-9][A-Z0-9_-]{1,39}$'),
  CONSTRAINT items_name_len CHECK (char_length(name) BETWEEN 2 AND 160),
  CONSTRAINT items_unit_len CHECK (char_length(unit) BETWEEN 1 AND 24),
  CONSTRAINT items_desc_len CHECK (char_length(description) <= 2000),
  CONSTRAINT items_location_len CHECK (char_length(location) <= 120),
  CONSTRAINT items_quantity_cap CHECK (quantity <= 100000000)
);
CREATE UNIQUE INDEX items_sku_unique ON items (upper(sku));
CREATE INDEX items_category_idx ON items (category_id);
CREATE INDEX items_name_idx ON items (lower(name));

-- Append-only audit trail: every quantity change on items is recorded here.
CREATE TABLE stock_movements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id         uuid NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
  type            text NOT NULL CHECK (type IN ('receive','issue','adjustment')),
  quantity        integer NOT NULL CHECK (quantity > 0),          -- magnitude for receive/issue
  delta           integer NOT NULL CHECK (delta <> 0),            -- signed change applied
  quantity_before integer NOT NULL CHECK (quantity_before >= 0),
  quantity_after  integer NOT NULL CHECK (quantity_after >= 0),
  reason          text NOT NULL DEFAULT '',                       -- required for adjustments (API)
  note            text NOT NULL DEFAULT '',
  performed_by    uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT movements_balance CHECK (quantity_after = quantity_before + delta),
  CONSTRAINT movements_reason_len CHECK (char_length(reason) <= 120),
  CONSTRAINT movements_note_len CHECK (char_length(note) <= 500),
  CONSTRAINT movements_type_shape CHECK (
    (type IN ('receive','issue') AND quantity = abs(delta))
    OR (type = 'adjustment')
  )
);
CREATE INDEX movements_item_idx ON stock_movements (item_id, created_at DESC);
CREATE INDEX movements_recent_idx ON stock_movements (created_at DESC);
CREATE INDEX movements_actor_idx ON stock_movements (performed_by);
