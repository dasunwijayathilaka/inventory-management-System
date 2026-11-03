import { config } from "../config";
import { hashPassword } from "../lib/password";
import { pool, query, withTransaction } from "./pool";

// No hardcoded fallback password.
// Environment configuration must provide the password.
const PASSWORD: string = process.env.ADMIN_PASSWORD ?? "";

if (PASSWORD.length < 16) {
  throw new Error(
    "ADMIN_PASSWORD must be configured with at least 16 characters.",
  );
}

// Create a demo user only if the user does not already exist.
async function ensureUser(
  email: string,
  displayName: string,
  role: string,
): Promise<string> {
  const existing = await query<{ id: string }>(
    "SELECT id FROM users WHERE lower(email) = lower($1)",
    [email],
  );

  if (existing.rows.length > 0) {
    return existing.rows[0].id;
  }

  const passwordHash = await hashPassword(PASSWORD);

  const inserted = await query<{ id: string }>(
    `INSERT INTO users (
      email,
      password_hash,
      display_name,
      role
    )
    VALUES ($1, $2, $3, $4)
    RETURNING id`,
    [email.toLowerCase(), passwordHash, displayName, role],
  );

  return inserted.rows[0].id;
}

// Create a category only if it does not already exist.
async function ensureCategory(
  id: string,
  name: string,
  description: string,
  createdBy: string,
): Promise<string> {
  const existing = await query<{ id: string }>(
    "SELECT id FROM categories WHERE lower(name) = lower($1)",
    [name],
  );

  if (existing.rows.length > 0) {
    return existing.rows[0].id;
  }

  const inserted = await query<{ id: string }>(
    `INSERT INTO categories (
      id,
      name,
      description,
      created_by
    )
    VALUES ($1, $2, $3, $4)
    RETURNING id`,
    [id, name, description, createdBy],
  );

  return inserted.rows[0].id;
}

// Inventory item seed data structure.
interface SeedItem {
  sku: string;
  name: string;
  category: string;
  quantity: number;
  reorder: number;
  unitCost: number;
  unit: string;
  location: string;
}

// Demo inventory items.
const ITEMS: SeedItem[] = [
  {
    sku: "ELEC-001",
    name: "USB-C Docking Station",
    category: "Electronics",
    quantity: 14,
    reorder: 5,
    unitCost: 119.99,
    unit: "ea",
    location: "Warehouse A / Shelf 1",
  },
  {
    sku: "ELEC-002",
    name: '27" LED Monitor',
    category: "Electronics",
    quantity: 4,
    reorder: 6,
    unitCost: 189.5,
    unit: "ea",
    location: "Warehouse A / Shelf 2",
  },
  {
    sku: "ELEC-003",
    name: "Wireless Keyboard",
    category: "Electronics",
    quantity: 0,
    reorder: 4,
    unitCost: 39.9,
    unit: "ea",
    location: "Warehouse A / Shelf 3",
  },
  {
    sku: "OFFC-001",
    name: "A4 Copy Paper (500 sheets)",
    category: "Office Supplies",
    quantity: 120,
    reorder: 40,
    unitCost: 5.75,
    unit: "ream",
    location: "Supply Room 1",
  },
  {
    sku: "OFFC-002",
    name: "Ballpoint Pen (box of 50)",
    category: "Office Supplies",
    quantity: 18,
    reorder: 10,
    unitCost: 12.4,
    unit: "box",
    location: "Supply Room 1",
  },
  {
    sku: "OFFC-003",
    name: "Sticky Notes (12 packs)",
    category: "Office Supplies",
    quantity: 7,
    reorder: 8,
    unitCost: 6.2,
    unit: "pack",
    location: "Supply Room 2",
  },
  {
    sku: "FURN-001",
    name: "Ergonomic Office Chair",
    category: "Furniture",
    quantity: 22,
    reorder: 4,
    unitCost: 245,
    unit: "ea",
    location: "Warehouse B",
  },
  {
    sku: "FURN-002",
    name: "Height-Adjustable Desk",
    category: "Furniture",
    quantity: 3,
    reorder: 3,
    unitCost: 429,
    unit: "ea",
    location: "Warehouse B",
  },
  {
    sku: "SAFE-001",
    name: "Safety Goggles (pair)",
    category: "Safety Equipment",
    quantity: 46,
    reorder: 20,
    unitCost: 8.15,
    unit: "pair",
    location: "Safety Cabinet",
  },
  {
    sku: "SAFE-002",
    name: "Fire Extinguisher 2kg",
    category: "Safety Equipment",
    quantity: 9,
    reorder: 6,
    unitCost: 55,
    unit: "ea",
    location: "Safety Cabinet",
  },
  {
    sku: "SAFE-003",
    name: "First Aid Kit (standard)",
    category: "Safety Equipment",
    quantity: 2,
    reorder: 5,
    unitCost: 34.75,
    unit: "kit",
    location: "Safety Cabinet",
  },
  {
    sku: "OFFC-004",
    name: "Toner Cartridge (black)",
    category: "Office Supplies",
    quantity: 11,
    reorder: 5,
    unitCost: 78.3,
    unit: "ea",
    location: "Print Station",
  },
];

// Fixed category IDs for local demo data.
const CATEGORY_IDS: Record<string, string> = {
  Electronics: "11111111-1111-4111-8111-111111111101",
  "Office Supplies": "11111111-1111-4111-8111-111111111102",
  Furniture: "11111111-1111-4111-8111-111111111103",
  "Safety Equipment": "11111111-1111-4111-8111-111111111104",
};

// Verify the exact development database before making changes.
async function verifySeedDatabase(): Promise<void> {
  if (
    config.nodeEnv !== "development" ||
    config.isTest ||
    config.databaseUrl !== process.env.DATABASE_URL
  ) {
    throw new Error("Seed blocked: development environment required.");
  }

  const dbUrl = new URL(config.databaseUrl);

  if (
    dbUrl.hostname !== "127.0.0.1" ||
    dbUrl.pathname !== "/inventory_management" ||
    dbUrl.username !== "inventory03_dev"
  ) {
    throw new Error("Seed blocked: unexpected database configuration.");
  }

  const identity = await query<{
    db_name: string;
    db_user: string;
  }>(
    `SELECT
      current_database() AS db_name,
      current_user AS db_user`,
  );

  if (
    identity.rows[0]?.db_name !== "inventory_management" ||
    identity.rows[0]?.db_user !== "inventory03_dev"
  ) {
    throw new Error("Seed blocked: database identity mismatch.");
  }
}

// Main seed operation.
async function main(): Promise<void> {
  // Safety verification must pass before inserting data.
  await verifySeedDatabase();

  console.log("Development database verified.");
  console.log("Starting inventory demo seed...");

  // Create local demo accounts.
  const adminId = await ensureUser(
    "admin@inventory.local",
    "Avery Admin",
    "admin",
  );

  const managerId = await ensureUser(
    "manager@inventory.local",
    "Morgan Manager",
    "manager",
  );

  await ensureUser("staff@inventory.local", "Sam Staff", "staff");

  console.log("Demo accounts verified; passwords hidden.");

  // Create categories.
  for (const [name, id] of Object.entries(CATEGORY_IDS)) {
    await ensureCategory(id, name, `${name} catalog`, adminId);
  }

  console.log("Inventory categories verified.");

  // Prevent duplicate demo item and movement inserts.
  const seeded = await query<{ count: number }>(
    "SELECT count(*)::int AS count FROM items",
  );

  if (seeded.rows[0].count > 0) {
    console.log("Items already present; skipping item/movement seed.");
    console.log("Seed completed; credentials not displayed.");
    return;
  }

  // Insert inventory data in one transaction.
  await withTransaction(async (t) => {
    for (const item of ITEMS) {
      const inserted = await t.query<{ id: string }>(
        `INSERT INTO items (
          sku,
          name,
          category_id,
          unit,
          quantity,
          reorder_level,
          unit_cost,
          location,
          created_by
        )
        VALUES ($1, $2, $3, $4, 0, $5, $6, $7, $8)
        RETURNING id`,
        [
          item.sku,
          item.name,
          CATEGORY_IDS[item.category],
          item.unit,
          item.reorder,
          item.unitCost,
          item.location,
          adminId,
        ],
      );

      const itemId = inserted.rows[0].id;

      // Record opening stock through movement history.
      if (item.quantity > 0) {
        await t.query(
          `INSERT INTO stock_movements (
            item_id,
            type,
            quantity,
            delta,
            quantity_before,
            quantity_after,
            reason,
            note,
            performed_by
          )
          VALUES (
            $1, 'receive', $2, $2, 0, $2,
            'Initial stock',
            'Seeded opening balance',
            $3
          )`,
          [itemId, item.quantity, managerId],
        );

        await t.query("UPDATE items SET quantity = $1 WHERE id = $2", [
          item.quantity,
          itemId,
        ]);
      }
    }

    // Demo adjustment movement.
    const monitor = await t.query<{
      id: string;
      quantity: number;
    }>("SELECT id, quantity FROM items WHERE sku = 'ELEC-002'");

    const mon = monitor.rows[0];

    if (!mon) {
      throw new Error("Demo monitor item not found.");
    }

    await t.query(
      `INSERT INTO stock_movements (
        item_id,
        type,
        quantity,
        delta,
        quantity_before,
        quantity_after,
        reason,
        note,
        performed_by
      )
      VALUES (
        $1, 'adjustment', 1, -1, $2, $3,
        'Damaged in transit',
        'One unit arrived cracked',
        $4
      )`,
      [mon.id, mon.quantity, mon.quantity - 1, adminId],
    );

    await t.query("UPDATE items SET quantity = $1 WHERE id = $2", [
      mon.quantity - 1,
      mon.id,
    ]);

    // Demo issue movement.
    const paper = await t.query<{
      id: string;
      quantity: number;
    }>("SELECT id, quantity FROM items WHERE sku = 'OFFC-001'");

    const pap = paper.rows[0];

    if (!pap) {
      throw new Error("Demo paper item not found.");
    }

    await t.query(
      `INSERT INTO stock_movements (
        item_id,
        type,
        quantity,
        delta,
        quantity_before,
        quantity_after,
        reason,
        note,
        performed_by
      )
      VALUES (
        $1, 'issue', 20, -20, $2, $3,
        '',
        'Monthly office restock',
        $4
      )`,
      [pap.id, pap.quantity, pap.quantity - 20, managerId],
    );

    await t.query("UPDATE items SET quantity = $1 WHERE id = $2", [
      pap.quantity - 20,
      pap.id,
    ]);
  });

  console.log("Seeded categories, inventory items, and movement history.");

  console.log("Demo accounts ready; passwords hidden.");
  console.log("Inventory demo seed completed successfully.");
}

// Close database connections on success or failure.
main()
  .then(async () => {
    await pool.end();
  })
  .catch(async (error: unknown) => {
    console.error(
      "Seed failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    process.exitCode = 1;
    await pool.end();
  });
