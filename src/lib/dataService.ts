import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  ActionProposal,
  AssistantMessageRecord,
  BillingUnit,
  CatalogItemRecord,
  ClientRecord,
  CurrencyCode,
  EXPENSE_CATEGORIES,
  ExpenseCategory,
  ExpenseRecord,
  InvoiceRecord,
  InvoiceStatus,
  ItemType,
  LIMITS,
  OrderLineItem,
  OrderRecord,
  OrderStatus,
  OrderType,
  UserWorkspace,
  WorkspaceData,
} from '../types/business';
import { nextRefNumber, offsetDateISO, todayISO, truncate } from './format';

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required.');
  return uid;
}

function userCol(uid: string, name: string) {
  return collection(db, 'users', uid, name);
}

function sanitizeLineItems(items: OrderLineItem[]): OrderLineItem[] {
  return items.slice(0, LIMITS.LINE_ITEMS).map((item) => ({
    ...(item.catalogItemId ? { catalogItemId: truncate(item.catalogItemId, 128) } : {}),
    name: truncate(String(item.name || 'Item').trim(), LIMITS.ITEM_NAME),
    type: item.type === 'service' ? 'service' : 'product',
    quantity: Math.max(0.01, Math.min(100000, Number(item.quantity) || 1)),
    unitPrice: Math.max(0, Math.min(10000000, Number(item.unitPrice) || 0)),
  }));
}

export async function ensureWorkspace(
  uid: string,
  displayName: string,
  email?: string,
): Promise<UserWorkspace> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserWorkspace;
    }
    const payload = {
      ownerId: uid,
      displayName: truncate(displayName || 'Workspace Owner', LIMITS.NAME),
      ...(email ? { email: truncate(email, LIMITS.EMAIL) } : {}),
      businessName: truncate(
        displayName ? `${displayName.split(' ')[0]}'s Studio` : 'TradeDesk Operations',
        LIMITS.NAME,
      ),
      currency: 'USD' as CurrencyCode,
      sampleSeeded: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return { ...payload, createdAt: null, updatedAt: null };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateWorkspaceSettings(
  updates: Partial<Pick<UserWorkspace, 'businessName' | 'currency' | 'displayName'>>,
) {
  const uid = requireUid();
  const path = `users/${uid}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.businessName !== undefined) {
      clean.businessName = truncate(updates.businessName.trim() || 'TradeDesk Operations', LIMITS.NAME);
    }
    if (updates.displayName !== undefined) {
      clean.displayName = truncate(updates.displayName.trim(), LIMITS.NAME);
    }
    if (updates.currency !== undefined) {
      clean.currency = updates.currency;
    }
    await updateDoc(doc(db, 'users', uid), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function loadAllWorkspaceData(uid: string): Promise<WorkspaceData> {
  const basePath = `users/${uid}`;
  try {
    const [wsSnap, clientsSnap, catalogSnap, ordersSnap, invoicesSnap, expensesSnap, msgSnap] =
      await Promise.all([
        getDoc(doc(db, 'users', uid)),
        getDocs(query(userCol(uid, 'clients'), where('ownerId', '==', uid), limit(150))),
        getDocs(query(userCol(uid, 'catalog'), where('ownerId', '==', uid), limit(150))),
        getDocs(query(userCol(uid, 'orders'), where('ownerId', '==', uid), limit(200))),
        getDocs(query(userCol(uid, 'invoices'), where('ownerId', '==', uid), limit(200))),
        getDocs(query(userCol(uid, 'expenses'), where('ownerId', '==', uid), limit(200))),
        getDocs(
          query(
            userCol(uid, 'assistantMessages'),
            where('ownerId', '==', uid),
            orderBy('createdAt', 'asc'),
            limit(60),
          ),
        ).catch(() =>
          getDocs(query(userCol(uid, 'assistantMessages'), where('ownerId', '==', uid), limit(60))),
        ),
      ]);

    const clients = clientsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ClientRecord, 'id'>) }));
    const catalog = catalogSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CatalogItemRecord, 'id'>) }));
    const orders = ordersSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }))
      .sort((a, b) => (b.orderDate || '').localeCompare(a.orderDate || '') || (b.orderNumber || '').localeCompare(a.orderNumber || ''));
    const invoices = invoicesSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<InvoiceRecord, 'id'>) }))
      .sort((a, b) => (b.issueDate || '').localeCompare(a.issueDate || '') || (b.invoiceNumber || '').localeCompare(a.invoiceNumber || ''));
    const expenses = expensesSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseRecord, 'id'>) }))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const messages = msgSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AssistantMessageRecord, 'id'>),
    }));

    return {
      workspace: wsSnap.exists() ? (wsSnap.data() as UserWorkspace) : null,
      clients,
      catalog,
      orders,
      invoices,
      expenses,
      messages,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, basePath);
  }
}

/* ---------- Clients ---------- */

export async function createClient(input: {
  name: string;
  company: string;
  email: string;
  phone: string;
  notes: string;
}): Promise<ClientRecord> {
  const uid = requireUid();
  const colRef = userCol(uid, 'clients');
  const newRef = doc(colRef);
  const data = {
    ownerId: uid,
    name: truncate(input.name.trim(), LIMITS.NAME),
    company: truncate(input.company.trim(), LIMITS.NAME),
    email: truncate(input.email.trim(), LIMITS.EMAIL),
    phone: truncate(input.phone.trim(), LIMITS.PHONE),
    notes: truncate(input.notes.trim(), LIMITS.NOTES),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(newRef, data);
    return { id: newRef.id, ...data };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/clients/${newRef.id}`);
  }
}

export async function updateClient(
  id: string,
  input: { name: string; company: string; email: string; phone: string; notes: string },
) {
  const uid = requireUid();
  const path = `users/${uid}/clients/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'clients', id), {
      name: truncate(input.name.trim(), LIMITS.NAME),
      company: truncate(input.company.trim(), LIMITS.NAME),
      email: truncate(input.email.trim(), LIMITS.EMAIL),
      phone: truncate(input.phone.trim(), LIMITS.PHONE),
      notes: truncate(input.notes.trim(), LIMITS.NOTES),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteClient(id: string) {
  const uid = requireUid();
  try {
    await deleteDoc(doc(db, 'users', uid, 'clients', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/clients/${id}`);
  }
}

/* ---------- Catalog ---------- */

export async function createCatalogItem(input: {
  name: string;
  sku: string;
  type: ItemType;
  category: string;
  unitPrice: number;
  unitCost: number;
  billingUnit: BillingUnit;
  stockQty: number;
  reorderThreshold: number;
}): Promise<CatalogItemRecord> {
  const uid = requireUid();
  const newRef = doc(userCol(uid, 'catalog'));
  const data = {
    ownerId: uid,
    name: truncate(input.name.trim(), LIMITS.ITEM_NAME),
    sku: truncate(input.sku.trim().toUpperCase() || 'SKU-NEW', LIMITS.SKU),
    type: input.type,
    category: truncate(input.category.trim(), LIMITS.CATEGORY),
    unitPrice: Math.max(0, Number(input.unitPrice) || 0),
    unitCost: Math.max(0, Number(input.unitCost) || 0),
    billingUnit: input.billingUnit,
    stockQty: input.type === 'product' ? Math.max(0, Number(input.stockQty) || 0) : 0,
    reorderThreshold: input.type === 'product' ? Math.max(0, Number(input.reorderThreshold) || 0) : 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(newRef, data);
    return { id: newRef.id, ...data };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/catalog/${newRef.id}`);
  }
}

export async function updateCatalogItem(
  id: string,
  input: {
    name: string;
    sku: string;
    type: ItemType;
    category: string;
    unitPrice: number;
    unitCost: number;
    billingUnit: BillingUnit;
    stockQty: number;
    reorderThreshold: number;
  },
) {
  const uid = requireUid();
  try {
    await updateDoc(doc(db, 'users', uid, 'catalog', id), {
      name: truncate(input.name.trim(), LIMITS.ITEM_NAME),
      sku: truncate(input.sku.trim().toUpperCase(), LIMITS.SKU),
      type: input.type,
      category: truncate(input.category.trim(), LIMITS.CATEGORY),
      unitPrice: Math.max(0, Number(input.unitPrice) || 0),
      unitCost: Math.max(0, Number(input.unitCost) || 0),
      billingUnit: input.billingUnit,
      stockQty: input.type === 'product' ? Math.max(0, Number(input.stockQty) || 0) : 0,
      reorderThreshold: input.type === 'product' ? Math.max(0, Number(input.reorderThreshold) || 0) : 0,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/catalog/${id}`);
  }
}

export async function adjustCatalogStock(id: string, newStockQty: number) {
  const uid = requireUid();
  try {
    await updateDoc(doc(db, 'users', uid, 'catalog', id), {
      stockQty: Math.max(0, Math.round(newStockQty)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/catalog/${id}`);
  }
}

export async function deleteCatalogItem(id: string) {
  const uid = requireUid();
  try {
    await deleteDoc(doc(db, 'users', uid, 'catalog', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/catalog/${id}`);
  }
}

/* ---------- Orders ---------- */

export async function createOrder(input: {
  orderNumber: string;
  clientId: string;
  clientName: string;
  orderType: OrderType;
  lineItems: OrderLineItem[];
  taxAmount: number;
  status: OrderStatus;
  dueDate: string;
  orderDate: string;
  notes: string;
}): Promise<OrderRecord> {
  const uid = requireUid();
  const cleanLines = sanitizeLineItems(input.lineItems);
  const subtotal = cleanLines.reduce((sum, li) => sum + li.quantity * li.unitPrice, 0);
  const tax = Math.max(0, Number(input.taxAmount) || 0);
  const total = Number((subtotal + tax).toFixed(2));
  const newRef = doc(userCol(uid, 'orders'));
  const data = {
    ownerId: uid,
    orderNumber: truncate(input.orderNumber.trim(), 32),
    clientId: truncate(input.clientId || '', 128),
    clientName: truncate(input.clientName.trim(), LIMITS.NAME),
    orderType: input.orderType,
    lineItems: cleanLines,
    subtotal: Number(subtotal.toFixed(2)),
    taxAmount: Number(tax.toFixed(2)),
    total,
    status: input.status,
    dueDate: truncate(input.dueDate || todayISO(), 20),
    orderDate: truncate(input.orderDate || todayISO(), 20),
    notes: truncate(input.notes.trim(), LIMITS.NOTES),
    inventoryDeducted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(newRef, data);
    return { id: newRef.id, ...data };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/orders/${newRef.id}`);
  }
}

export async function updateOrderStatus(
  order: OrderRecord,
  newStatus: OrderStatus,
  deductInventory: boolean,
  catalog: CatalogItemRecord[],
) {
  const uid = requireUid();
  try {
    if (deductInventory && newStatus === 'fulfilled' && !order.inventoryDeducted) {
      const batch = writeBatch(db);
      for (const li of order.lineItems) {
        if (li.type === 'product' && li.catalogItemId) {
          const item = catalog.find((c) => c.id === li.catalogItemId);
          if (item) {
            batch.update(doc(db, 'users', uid, 'catalog', item.id), {
              stockQty: Math.max(0, Math.round(item.stockQty - li.quantity)),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
      batch.update(doc(db, 'users', uid, 'orders', order.id), {
        status: newStatus,
        inventoryDeducted: true,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return;
    }

    await updateDoc(doc(db, 'users', uid, 'orders', order.id), {
      status: newStatus,
      inventoryDeducted: order.inventoryDeducted,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/orders/${order.id}`);
  }
}

export async function deleteOrder(id: string) {
  const uid = requireUid();
  try {
    await deleteDoc(doc(db, 'users', uid, 'orders', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/orders/${id}`);
  }
}

/* ---------- Invoices ---------- */

export async function createInvoice(input: {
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
}): Promise<InvoiceRecord> {
  const uid = requireUid();
  const newRef = doc(userCol(uid, 'invoices'));
  const data = {
    ownerId: uid,
    invoiceNumber: truncate(input.invoiceNumber.trim(), 32),
    orderId: truncate(input.orderId || '', 128),
    clientId: truncate(input.clientId || '', 128),
    clientName: truncate(input.clientName.trim(), LIMITS.NAME),
    amount: Math.max(0, Number(input.amount) || 0),
    amountPaid: Math.max(0, Number(input.amountPaid) || 0),
    status: input.status,
    issueDate: truncate(input.issueDate || todayISO(), 20),
    dueDate: truncate(input.dueDate || offsetDateISO(14), 20),
    paymentMethod: truncate(input.paymentMethod || '', 40),
    notes: truncate(input.notes.trim(), LIMITS.NOTES),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(newRef, data);
    return { id: newRef.id, ...data };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/invoices/${newRef.id}`);
  }
}

export async function recordInvoicePayment(
  invoice: InvoiceRecord,
  paymentAmount: number,
  paymentMethod: string,
) {
  const uid = requireUid();
  const nextPaid = Math.min(invoice.amount, Number((invoice.amountPaid + paymentAmount).toFixed(2)));
  const nextStatus: InvoiceStatus = nextPaid >= invoice.amount ? 'paid' : invoice.status === 'draft' ? 'sent' : invoice.status;
  try {
    await updateDoc(doc(db, 'users', uid, 'invoices', invoice.id), {
      amountPaid: Math.max(0, nextPaid),
      status: nextStatus,
      paymentMethod: truncate(paymentMethod, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/invoices/${invoice.id}`);
  }
}

export async function updateInvoiceStatus(id: string, status: InvoiceStatus) {
  const uid = requireUid();
  try {
    await updateDoc(doc(db, 'users', uid, 'invoices', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/invoices/${id}`);
  }
}

export async function deleteInvoice(id: string) {
  const uid = requireUid();
  try {
    await deleteDoc(doc(db, 'users', uid, 'invoices', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/invoices/${id}`);
  }
}

/* ---------- Expenses ---------- */

export async function createExpense(input: {
  description: string;
  vendor: string;
  category: ExpenseCategory;
  amount: number;
  date: string;
  notes: string;
}): Promise<ExpenseRecord> {
  const uid = requireUid();
  const newRef = doc(userCol(uid, 'expenses'));
  const data = {
    ownerId: uid,
    description: truncate(input.description.trim(), LIMITS.DESCRIPTION),
    vendor: truncate(input.vendor.trim(), LIMITS.NAME),
    category: input.category,
    amount: Math.max(0, Number(input.amount) || 0),
    date: truncate(input.date || todayISO(), 20),
    notes: truncate(input.notes.trim(), LIMITS.EXPENSE_NOTES),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(newRef, data);
    return { id: newRef.id, ...data };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/expenses/${newRef.id}`);
  }
}

export async function deleteExpense(id: string) {
  const uid = requireUid();
  try {
    await deleteDoc(doc(db, 'users', uid, 'expenses', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/expenses/${id}`);
  }
}

/* ---------- AI Assistant Messages ---------- */

export async function saveAssistantMessage(
  role: 'user' | 'assistant',
  text: string,
  proposals: ActionProposal[] = [],
): Promise<AssistantMessageRecord> {
  const uid = requireUid();
  const newRef = doc(userCol(uid, 'assistantMessages'));
  const boundedProposals = proposals.slice(0, LIMITS.PROPOSALS);
  const data = {
    ownerId: uid,
    role,
    text: truncate(text.trim() || ' ', LIMITS.MESSAGE),
    proposals: boundedProposals,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(newRef, data);
    return { id: newRef.id, ...data };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/assistantMessages/${newRef.id}`);
  }
}

export async function updateMessageProposals(messageId: string, proposals: ActionProposal[]) {
  const uid = requireUid();
  try {
    await updateDoc(doc(db, 'users', uid, 'assistantMessages', messageId), {
      proposals: proposals.slice(0, LIMITS.PROPOSALS),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/assistantMessages/${messageId}`);
  }
}

export async function clearAssistantHistory(messages: AssistantMessageRecord[]) {
  const uid = requireUid();
  try {
    const batch = writeBatch(db);
    for (const msg of messages) {
      batch.delete(doc(db, 'users', uid, 'assistantMessages', msg.id));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/assistantMessages`);
  }
}

/* ---------- Approval-Gated Proposal Execution ---------- */

export async function executeApprovedProposal(
  proposal: ActionProposal,
  snapshot: WorkspaceData,
): Promise<string> {
  const p = proposal.payload;
  switch (proposal.actionType) {
    case 'create_client': {
      const created = await createClient({
        name: String(p.name || 'New Client'),
        company: String(p.company || ''),
        email: String(p.email || ''),
        phone: String(p.phone || ''),
        notes: String(p.notes || ''),
      });
      return `Added client ${created.name}.`;
    }
    case 'add_catalog_item': {
      const itemType: ItemType = p.type === 'service' ? 'service' : 'product';
      const unit: BillingUnit =
        p.billingUnit === 'hour' || p.billingUnit === 'project' || p.billingUnit === 'retainer'
          ? p.billingUnit
          : 'unit';
      const created = await createCatalogItem({
        name: String(p.name || 'New Offering'),
        sku: String(p.sku || `SKU-${Math.floor(Math.random() * 900 + 100)}`),
        type: itemType,
        category: String(p.category || 'General'),
        unitPrice: Number(p.unitPrice) || 0,
        unitCost: Number(p.unitCost) || 0,
        billingUnit: unit,
        stockQty: Number(p.stockQty) || 0,
        reorderThreshold: Number(p.reorderThreshold) || 5,
      });
      return `Added ${created.type} "${created.name}" to catalog.`;
    }
    case 'adjust_stock': {
      const itemId = String(p.itemId || '');
      const item =
        snapshot.catalog.find((c) => c.id === itemId) ||
        snapshot.catalog.find((c) => c.name.toLowerCase() === String(p.itemName || '').toLowerCase());
      if (!item) throw new Error('Matching catalog product not found.');
      const nextQty = Math.max(0, Math.round(item.stockQty + Number(p.delta || 0)));
      await adjustCatalogStock(item.id, nextQty);
      return `Updated stock for ${item.name} to ${nextQty} units.`;
    }
    case 'create_order': {
      const rawItems = Array.isArray(p.lineItems) ? p.lineItems : [];
      const lineItems: OrderLineItem[] = rawItems.map((raw) => {
        const obj = raw as Record<string, unknown>;
        const matched = snapshot.catalog.find(
          (c) => c.name.toLowerCase() === String(obj.name || '').toLowerCase(),
        );
        return {
          ...(matched ? { catalogItemId: matched.id } : {}),
          name: String(obj.name || 'Line Item'),
          type: obj.type === 'service' ? 'service' : 'product',
          quantity: Number(obj.quantity) || 1,
          unitPrice: Number(obj.unitPrice) || (matched ? matched.unitPrice : 0),
        };
      });
      const clientName = String(p.clientName || 'Walk-in Client');
      const matchedClient = snapshot.clients.find(
        (c) =>
          c.name.toLowerCase() === clientName.toLowerCase() ||
          c.company.toLowerCase() === clientName.toLowerCase(),
      );
      const orderType: OrderType =
        p.orderType === 'product' || p.orderType === 'service' || p.orderType === 'hybrid'
          ? p.orderType
          : lineItems.some((l) => l.type === 'product') && lineItems.some((l) => l.type === 'service')
            ? 'hybrid'
            : lineItems.some((l) => l.type === 'service')
              ? 'service'
              : 'product';
      const orderNumber = nextRefNumber(
        'ORD',
        snapshot.orders.map((o) => o.orderNumber),
      );
      const created = await createOrder({
        orderNumber,
        clientId: matchedClient?.id || '',
        clientName: matchedClient?.name || clientName,
        orderType,
        lineItems: lineItems.length ? lineItems : [{ name: 'General Order', type: 'service', quantity: 1, unitPrice: 0 }],
        taxAmount: 0,
        status: 'pending',
        dueDate: String(p.dueDate || offsetDateISO(7)),
        orderDate: todayISO(),
        notes: String(p.notes || ''),
      });
      return `Created order ${created.orderNumber} for ${created.clientName}.`;
    }
    case 'update_order_status': {
      const orderId = String(p.orderId || '');
      const orderNumber = String(p.orderNumber || '');
      const target =
        snapshot.orders.find((o) => o.id === orderId) ||
        snapshot.orders.find((o) => o.orderNumber.toLowerCase() === orderNumber.toLowerCase());
      if (!target) throw new Error('Matching order not found.');
      const nextStatus: OrderStatus =
        p.newStatus === 'in_progress' || p.newStatus === 'fulfilled' || p.newStatus === 'cancelled'
          ? p.newStatus
          : 'pending';
      await updateOrderStatus(target, nextStatus, Boolean(p.deductInventory), snapshot.catalog);
      return `Order ${target.orderNumber} updated to ${nextStatus.replace('_', ' ')}.`;
    }
    case 'create_invoice': {
      const clientName = String(p.clientName || 'Client');
      const matchedClient = snapshot.clients.find(
        (c) =>
          c.name.toLowerCase() === clientName.toLowerCase() ||
          c.company.toLowerCase() === clientName.toLowerCase(),
      );
      const invoiceNumber = nextRefNumber(
        'INV',
        snapshot.invoices.map((i) => i.invoiceNumber),
      );
      const created = await createInvoice({
        invoiceNumber,
        orderId: String(p.orderId || ''),
        clientId: matchedClient?.id || '',
        clientName: matchedClient?.name || clientName,
        amount: Number(p.amount) || 0,
        amountPaid: 0,
        status: p.status === 'sent' ? 'sent' : 'draft',
        issueDate: todayISO(),
        dueDate: String(p.dueDate || offsetDateISO(14)),
        paymentMethod: '',
        notes: String(p.notes || ''),
      });
      return `Created invoice ${created.invoiceNumber} for ${created.clientName}.`;
    }
    case 'record_payment': {
      const invoiceId = String(p.invoiceId || '');
      const invoiceNumber = String(p.invoiceNumber || '');
      const target =
        snapshot.invoices.find((i) => i.id === invoiceId) ||
        snapshot.invoices.find((i) => i.invoiceNumber.toLowerCase() === invoiceNumber.toLowerCase());
      if (!target) throw new Error('Matching invoice not found.');
      await recordInvoicePayment(target, Number(p.amount) || 0, String(p.paymentMethod || 'Bank Transfer'));
      return `Recorded payment on ${target.invoiceNumber}.`;
    }
    case 'log_expense': {
      const rawCat = String(p.category || 'Operations');
      const category = (EXPENSE_CATEGORIES.includes(rawCat as ExpenseCategory)
        ? rawCat
        : 'Operations') as ExpenseCategory;
      const created = await createExpense({
        description: String(p.description || 'Business expense'),
        vendor: String(p.vendor || 'Vendor'),
        category,
        amount: Number(p.amount) || 0,
        date: String(p.date || todayISO()),
        notes: '',
      });
      return `Logged ${created.category} expense: ${created.description}.`;
    }
    default:
      throw new Error(`Unsupported proposal action: ${proposal.actionType}`);
  }
}

/* ---------- One-Time Optional Sample Workspace Seeding ---------- */

export async function seedSampleBusinessData(): Promise<void> {
  const uid = requireUid();
  const batch = writeBatch(db);

  const clientIds: Record<string, string> = {};
  const clientsData = [
    { key: 'meridian', name: 'Maya Lin', company: 'Meridian Interiors', email: 'maya@meridianinteriors.example', phone: '+1 (415) 555-0142', notes: 'Quarterly hospitality buyer + lighting layout retainer.' },
    { key: 'northstar', name: 'Devon Brooks', company: 'Northstar Coffee Co.', email: 'devon@northstarcoffee.example', phone: '+1 (503) 555-0198', notes: 'Multi-location retail partner, net-15 terms.' },
    { key: 'kestrel', name: 'Elena Rostova', company: 'Kestrel Architecture', email: 'elena@kestrelarch.example', phone: '+1 (212) 555-0174', notes: 'Custom studio commissions and installation support.' },
    { key: 'harbor', name: 'Samuel Okafor', company: 'Harbor Goods', email: 'sam@harborgoods.example', phone: '+1 (206) 555-0163', notes: 'Online boutique reseller.' },
  ];
  for (const c of clientsData) {
    const ref = doc(userCol(uid, 'clients'));
    clientIds[c.key] = ref.id;
    batch.set(ref, {
      ownerId: uid,
      name: c.name,
      company: c.company,
      email: c.email,
      phone: c.phone,
      notes: c.notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const catalogIds: Record<string, string> = {};
  const catalogData: Array<{
    key: string;
    name: string;
    sku: string;
    type: ItemType;
    category: string;
    unitPrice: number;
    unitCost: number;
    billingUnit: BillingUnit;
    stockQty: number;
    reorderThreshold: number;
  }> = [
    { key: 'lamp', name: 'Matte Ceramic Desk Lamp', sku: 'PRD-101', type: 'product', category: 'Lighting', unitPrice: 280, unitCost: 112, billingUnit: 'unit', stockQty: 18, reorderThreshold: 8 },
    { key: 'vessel', name: 'Stoneware Serving Vessel', sku: 'PRD-104', type: 'product', category: 'Objects', unitPrice: 145, unitCost: 54, billingUnit: 'unit', stockQty: 4, reorderThreshold: 10 },
    { key: 'caliper', name: 'Brushed Brass Desk Set', sku: 'PRD-109', type: 'product', category: 'Hardware', unitPrice: 210, unitCost: 82, billingUnit: 'unit', stockQty: 2, reorderThreshold: 6 },
    { key: 'tray', name: 'Slate Architectural Tray', sku: 'PRD-112', type: 'product', category: 'Objects', unitPrice: 95, unitCost: 35, billingUnit: 'unit', stockQty: 27, reorderThreshold: 10 },
    { key: 'consult', name: 'Brand & Space Consultation', sku: 'SRV-201', type: 'service', category: 'Advisory', unitPrice: 175, unitCost: 45, billingUnit: 'hour', stockQty: 0, reorderThreshold: 0 },
    { key: 'retainer', name: 'Monthly Operations Retainer', sku: 'SRV-205', type: 'service', category: 'Retainer', unitPrice: 2400, unitCost: 480, billingUnit: 'retainer', stockQty: 0, reorderThreshold: 0 },
    { key: 'install', name: 'Custom Installation Package', sku: 'SRV-210', type: 'service', category: 'Delivery', unitPrice: 850, unitCost: 260, billingUnit: 'project', stockQty: 0, reorderThreshold: 0 },
  ];
  for (const item of catalogData) {
    const ref = doc(userCol(uid, 'catalog'));
    catalogIds[item.key] = ref.id;
    batch.set(ref, {
      ownerId: uid,
      name: item.name,
      sku: item.sku,
      type: item.type,
      category: item.category,
      unitPrice: item.unitPrice,
      unitCost: item.unitCost,
      billingUnit: item.billingUnit,
      stockQty: item.stockQty,
      reorderThreshold: item.reorderThreshold,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const ordersData = [
    {
      num: 'ORD-1001',
      client: 'meridian',
      clientName: 'Maya Lin',
      type: 'hybrid' as OrderType,
      status: 'fulfilled' as OrderStatus,
      orderDate: offsetDateISO(-48),
      dueDate: offsetDateISO(-38),
      notes: 'Lobby lighting refresh and spatial placement consult.',
      lines: [
        { catalogItemId: catalogIds.lamp, name: 'Matte Ceramic Desk Lamp', type: 'product' as ItemType, quantity: 6, unitPrice: 280 },
        { catalogItemId: catalogIds.consult, name: 'Brand & Space Consultation', type: 'service' as ItemType, quantity: 8, unitPrice: 175 },
      ],
    },
    {
      num: 'ORD-1002',
      client: 'northstar',
      clientName: 'Devon Brooks',
      type: 'product' as OrderType,
      status: 'fulfilled' as OrderStatus,
      orderDate: offsetDateISO(-31),
      dueDate: offsetDateISO(-24),
      notes: 'Flagship cafe counterware restock.',
      lines: [
        { catalogItemId: catalogIds.vessel, name: 'Stoneware Serving Vessel', type: 'product' as ItemType, quantity: 14, unitPrice: 145 },
        { catalogItemId: catalogIds.tray, name: 'Slate Architectural Tray', type: 'product' as ItemType, quantity: 10, unitPrice: 95 },
      ],
    },
    {
      num: 'ORD-1003',
      client: 'kestrel',
      clientName: 'Elena Rostova',
      type: 'service' as OrderType,
      status: 'fulfilled' as OrderStatus,
      orderDate: offsetDateISO(-22),
      dueDate: offsetDateISO(-15),
      notes: 'Q4 operations retainer billing.',
      lines: [
        { catalogItemId: catalogIds.retainer, name: 'Monthly Operations Retainer', type: 'service' as ItemType, quantity: 1, unitPrice: 2400 },
      ],
    },
    {
      num: 'ORD-1004',
      client: 'harbor',
      clientName: 'Samuel Okafor',
      type: 'hybrid' as OrderType,
      status: 'in_progress' as OrderStatus,
      orderDate: offsetDateISO(-9),
      dueDate: offsetDateISO(4),
      notes: 'Seasonal launch pack with studio installation.',
      lines: [
        { catalogItemId: catalogIds.caliper, name: 'Brushed Brass Desk Set', type: 'product' as ItemType, quantity: 5, unitPrice: 210 },
        { catalogItemId: catalogIds.install, name: 'Custom Installation Package', type: 'service' as ItemType, quantity: 1, unitPrice: 850 },
      ],
    },
    {
      num: 'ORD-1005',
      client: 'meridian',
      clientName: 'Maya Lin',
      type: 'hybrid' as OrderType,
      status: 'pending' as OrderStatus,
      orderDate: offsetDateISO(-2),
      dueDate: offsetDateISO(10),
      notes: 'Boutique suite upgrade package.',
      lines: [
        { catalogItemId: catalogIds.lamp, name: 'Matte Ceramic Desk Lamp', type: 'product' as ItemType, quantity: 4, unitPrice: 280 },
        { catalogItemId: catalogIds.consult, name: 'Brand & Space Consultation', type: 'service' as ItemType, quantity: 6, unitPrice: 175 },
      ],
    },
  ];

  const orderIds: Record<string, string> = {};
  for (const o of ordersData) {
    const ref = doc(userCol(uid, 'orders'));
    orderIds[o.num] = ref.id;
    const subtotal = o.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
    batch.set(ref, {
      ownerId: uid,
      orderNumber: o.num,
      clientId: clientIds[o.client],
      clientName: o.clientName,
      orderType: o.type,
      lineItems: o.lines,
      subtotal,
      taxAmount: 0,
      total: subtotal,
      status: o.status,
      dueDate: o.dueDate,
      orderDate: o.orderDate,
      notes: o.notes,
      inventoryDeducted: o.status === 'fulfilled',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const invoicesData = [
    { num: 'INV-1001', order: 'ORD-1001', client: 'meridian', clientName: 'Maya Lin', amount: 3080, paid: 3080, status: 'paid' as InvoiceStatus, issue: offsetDateISO(-46), due: offsetDateISO(-32), method: 'ACH', notes: 'Paid in full.' },
    { num: 'INV-1002', order: 'ORD-1002', client: 'northstar', clientName: 'Devon Brooks', amount: 2980, paid: 2980, status: 'paid' as InvoiceStatus, issue: offsetDateISO(-30), due: offsetDateISO(-16), method: 'Bank Transfer', notes: 'Net-15 settled.' },
    { num: 'INV-1003', order: 'ORD-1003', client: 'kestrel', clientName: 'Elena Rostova', amount: 2400, paid: 0, status: 'overdue' as InvoiceStatus, issue: offsetDateISO(-21), due: offsetDateISO(-6), method: '', notes: 'Reminder pending.' },
    { num: 'INV-1004', order: 'ORD-1004', client: 'harbor', clientName: 'Samuel Okafor', amount: 1900, paid: 950, status: 'sent' as InvoiceStatus, issue: offsetDateISO(-8), due: offsetDateISO(7), method: 'Card', notes: '50% deposit received.' },
    { num: 'INV-1005', order: 'ORD-1005', client: 'meridian', clientName: 'Maya Lin', amount: 2170, paid: 0, status: 'draft' as InvoiceStatus, issue: offsetDateISO(-1), due: offsetDateISO(14), method: '', notes: 'Ready to send once schedule confirms.' },
  ];
  for (const inv of invoicesData) {
    const ref = doc(userCol(uid, 'invoices'));
    batch.set(ref, {
      ownerId: uid,
      invoiceNumber: inv.num,
      orderId: orderIds[inv.order],
      clientId: clientIds[inv.client],
      clientName: inv.clientName,
      amount: inv.amount,
      amountPaid: inv.paid,
      status: inv.status,
      issueDate: inv.issue,
      dueDate: inv.due,
      paymentMethod: inv.method,
      notes: inv.notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const expensesData: Array<{ desc: string; vendor: string; cat: ExpenseCategory; amount: number; date: string; notes: string }> = [
    { desc: 'Kiln firing & stoneware batch', vendor: 'Pacific Clay Works', cat: 'Inventory', amount: 1240, date: offsetDateISO(-42), notes: 'Q4 vessel replenishment.' },
    { desc: 'Freight & protective crating', vendor: 'Atlas Freight', cat: 'Shipping', amount: 315, date: offsetDateISO(-29), notes: 'Northstar delivery.' },
    { desc: 'Studio software & accounting suite', vendor: 'Linearity Cloud', cat: 'Software', amount: 185, date: offsetDateISO(-18), notes: 'Monthly seat renewals.' },
    { desc: 'Brass fabrication contractor', vendor: 'Vance Metal Studio', cat: 'Contractor', amount: 640, date: offsetDateISO(-12), notes: 'Custom caliper run.' },
    { desc: 'Trade lookbook print campaign', vendor: 'Presshouse Print', cat: 'Marketing', amount: 420, date: offsetDateISO(-5), notes: 'Retail partner mailers.' },
  ];
  for (const exp of expensesData) {
    const ref = doc(userCol(uid, 'expenses'));
    batch.set(ref, {
      ownerId: uid,
      description: exp.desc,
      vendor: exp.vendor,
      category: exp.cat,
      amount: exp.amount,
      date: exp.date,
      notes: exp.notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'users', uid), {
    sampleSeeded: true,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/seed`);
  }
}
