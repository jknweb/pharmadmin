export type Branch = { id: string; name: string; code: string; is_main: boolean; status: string };

export type Workspace = {
  pharmacy: {
    id: string;
    slug: string;
    name: string;
    status: string;
    base_currency: string;
    secondary_currency: string | null;
    timezone: string;
    phone: string | null;
    email: string | null;
    address: string | null;
    city: string | null;
    license_number: string | null;
    legal_name: string | null;
    tax_id: string | null;
    settings: {
      expiry_thresholds_days?: number[];
      max_discount_percent?: number;
      allow_customer_credit?: boolean;
      receipt_footer?: string;
    } | null;
    suspended_reason: string | null;
  };
  role: { code: string; name: string; rank: number };
  support: boolean;
  permissions: string[];
  writable: boolean;
  branches: Branch[];
  subscription: {
    status: string;
    billing_cycle: string;
    trial_ends_at: string | null;
    current_period_end: string | null;
    plan: { code: string; name: string; max_branches: number | null; max_users: number | null; max_products: number | null };
  } | null;
  open_cash_session: { id: string; branch_id: string; register_id: string; opened_at: string } | null;
  unread_notifications: number;
};
