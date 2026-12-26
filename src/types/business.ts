export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD';
export type ItemType = 'product' | 'service';
export type BillingUnit = 'unit' | 'hour' | 'project' | 'retainer';
export type OrderType = 'product' | 'service' | 'hybrid';
export type OrderStatus = 'pending' | 'in_progress' | 'fulfilled' | 'cancelled';
export type InvoiceStatus = 'draft' | 'sent' | 'paid' | 'overdue';
export type ExpenseCategory =
  | 'Inventory'
  | 'Software'
  | 'Shipping'
  | 'Marketing'
  | 'Contractor'
  | 'Operations'
  | 'Other';

export type NavSection =
  | 'overview'
  | 'orders'
  | 'finance'
  | 'inventory'
  | 'clients'
  | 'analytics'
  | 'assistant';

export const LIMITS = {
  NAME: 120,
  ITEM_NAME: 140,
  SKU: 40,
  CATEGORY: 60,
  EMAIL: 200,
  PHONE: 40,
  NOTES: 1000,
  DESCRIPTION: 200,
  EXPENSE_NOTES: 500,
  MESSAGE: 6000,
  LINE_ITEMS: 25,
  PROPOSALS: 10,
} as const;

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Inventory',
  'Software',
  'Shipping',
  'Marketing',
  'Contractor',
  'Operations',
  'Other',
];

export const PAYMENT_METHODS = [
  'Bank Transfer',
  'Card',
  'ACH',
  'Check',
  'Cash',
  'Other',
] as const;

export interface UserWorkspace {
  ownerId: string;
  displayName: string;
  email?: string;
  businessName: string;
  currency: CurrencyCode;
  sampleSeeded: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClientRecord {
  id: string;
  ownerId: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CatalogItemRecord {
  id: string;
  ownerId: string;
  name: string;
  sku: string;
  type: ItemType;
  category: string;
  unitPrice: number;
  unitCost: number;
  billingUnit: BillingUnit;
  stockQty: number;
  reorderThreshold: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderLineItem {
  catalogItemId?: string;
  name: string;
  type: ItemType;
  quantity: number;
  unitPrice: number;
}

export interface OrderRecord {
  id: string;
  ownerId: string;
  orderNumber: string;
  clientId: string;
  clientName: string;
  orderType: OrderType;
  lineItems: OrderLineItem[];
  subtotal: number;
  taxAmount: number;
  total: number;
  status: OrderStatus;
  dueDate: string;
  orderDate: string;
  notes: string;
  inventoryDeducted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InvoiceRecord {
  id: string;
  ownerId: string;
  invoiceNumber: string;
  orderId: string;
  clientId: string;
  clientName: string;
  amount: number;
  amountPaid: number;
  status: InvoiceStatus;
  issueDate: string;
  dueDate: string;
  paymentMethod: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExpenseRecord {
  id: string;
  ownerId: string;
  description: string;
  vendor: string;
  category: ExpenseCategory;
  amount: number;
  date: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ProposalStatus = 'pending' | 'applied' | 'dismissed';

export interface ActionProposal {
  id: string;
  actionType:
    | 'create_order'
    | 'update_order_status'
    | 'create_invoice'
    | 'record_payment'
    | 'log_expense'
    | 'adjust_stock'
    | 'create_client'
    | 'add_catalog_item'
    | string;
  summary: string;
  payload: Record<string, unknown>;
  status: ProposalStatus;
}

export interface AssistantMessageRecord {
  id: string;
  ownerId: string;
  role: 'user' | 'assistant';
  text: string;
  proposals: ActionProposal[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkspaceData {
  workspace: UserWorkspace | null;
  clients: ClientRecord[];
  catalog: CatalogItemRecord[];
  orders: OrderRecord[];
  invoices: InvoiceRecord[];
  expenses: ExpenseRecord[];
  messages: AssistantMessageRecord[];
}
