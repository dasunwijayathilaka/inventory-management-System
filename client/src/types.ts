export interface Category {
  id: string;
  name: string;
  description: string;
  created_at?: string;
  item_count?: number;
}

export interface Item {
  id: string;
  sku: string;
  name: string;
  description: string;
  unit: string;
  quantity: number;
  reorder_level: number;
  unit_cost: string | number;
  location: string;
  is_active: boolean;
  category_id: string;
  category_name?: string;
  created_at?: string;
  updated_at?: string;
  is_low?: boolean;
  is_out?: boolean;
  stock_value?: string | number;
}

export type MovementType = 'receive' | 'issue' | 'adjustment';

export interface Movement {
  id: string;
  item_id?: string;
  item_sku?: string;
  item_name?: string;
  type: MovementType;
  quantity: number | null;
  delta: number;
  quantity_before: number;
  quantity_after: number;
  reason: string;
  note: string;
  created_at: string;
  performed_by?: string;
  performed_by_id?: string;
}

export interface DashboardData {
  totals: {
    items: number;
    categories: number;
    stock_value: string | number;
    low_stock: number;
    out_of_stock: number;
    movements_today: number;
  };
  byCategory: { id: string; name: string; item_count: number; stock_value: string | number }[];
  lowStock: {
    id: string;
    sku: string;
    name: string;
    quantity: number;
    reorder_level: number;
    unit: string;
    category_name: string;
  }[];
  recentMovements: Movement[];
}

export interface SafeUser {
  id: string;
  email: string;
  displayName: string;
  role: 'admin' | 'manager' | 'staff';
  isActive?: boolean;
}
