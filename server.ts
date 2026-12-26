import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const ASSISTANT_TOOLS = [
  {
    type: 'function' as const,
    name: 'create_order',
    description:
      'Propose creating a new hybrid product or service order for a client. Always check client names and catalog items in context first.',
    parameters: {
      type: 'object',
      properties: {
        clientName: { type: 'string', description: 'Client full name or company name.' },
        orderType: {
          type: 'string',
          enum: ['product', 'service', 'hybrid'],
          description: 'Whether this order contains physical products, services, or both.',
        },
        dueDate: {
          type: 'string',
          description: 'Target due date in YYYY-MM-DD format.',
        },
        notes: { type: 'string', description: 'Optional order instructions or summary.' },
        lineItems: {
          type: 'array',
          description: 'List of products or services included in the order.',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Item or service name.' },
              type: { type: 'string', enum: ['product', 'service'] },
              quantity: { type: 'number', description: 'Quantity or hours.' },
              unitPrice: { type: 'number', description: 'Price per unit or hour.' },
            },
            required: ['name', 'type', 'quantity', 'unitPrice'],
          },
        },
      },
      required: ['clientName', 'orderType', 'dueDate', 'lineItems'],
    },
  },
  {
    type: 'function' as const,
    name: 'update_order_status',
    description: 'Propose updating the fulfillment status of an existing order.',
    parameters: {
      type: 'object',
      properties: {
        orderId: { type: 'string', description: 'Firestore ID of the target order.' },
        orderNumber: { type: 'string', description: 'Human-readable order reference like ORD-1004.' },
        newStatus: {
          type: 'string',
          enum: ['pending', 'in_progress', 'fulfilled', 'cancelled'],
        },
        deductInventory: {
          type: 'boolean',
          description: 'Set true if marking fulfilled and product stock should be deducted.',
        },
      },
      required: ['orderId', 'orderNumber', 'newStatus'],
    },
  },
  {
    type: 'function' as const,
    name: 'create_invoice',
    description: 'Propose creating a new client invoice, optionally linked to an order.',
    parameters: {
      type: 'object',
      properties: {
        clientName: { type: 'string', description: 'Client name to bill.' },
        orderId: { type: 'string', description: 'Optional linked order ID.' },
        amount: { type: 'number', description: 'Invoice total amount.' },
        dueDate: { type: 'string', description: 'Due date in YYYY-MM-DD format.' },
        status: { type: 'string', enum: ['draft', 'sent'] },
        notes: { type: 'string', description: 'Invoice memo or payment instructions.' },
      },
      required: ['clientName', 'amount', 'dueDate', 'status'],
    },
  },
  {
    type: 'function' as const,
    name: 'record_payment',
    description: 'Propose recording a payment against an existing invoice.',
    parameters: {
      type: 'object',
      properties: {
        invoiceId: { type: 'string', description: 'Firestore ID of the invoice.' },
        invoiceNumber: { type: 'string', description: 'Human-readable invoice reference.' },
        amount: { type: 'number', description: 'Payment amount received.' },
        paymentMethod: {
          type: 'string',
          enum: ['Bank Transfer', 'Card', 'ACH', 'Check', 'Cash', 'Other'],
        },
      },
      required: ['invoiceId', 'invoiceNumber', 'amount', 'paymentMethod'],
    },
  },
  {
    type: 'function' as const,
    name: 'log_expense',
    description: 'Propose logging a new business expense in the financial ledger.',
    parameters: {
      type: 'object',
      properties: {
        description: { type: 'string', description: 'Short expense description.' },
        vendor: { type: 'string', description: 'Vendor or payee name.' },
        category: {
          type: 'string',
          enum: ['Inventory', 'Software', 'Shipping', 'Marketing', 'Contractor', 'Operations', 'Other'],
        },
        amount: { type: 'number', description: 'Expense amount.' },
        date: { type: 'string', description: 'Expense date in YYYY-MM-DD format.' },
      },
      required: ['description', 'vendor', 'category', 'amount', 'date'],
    },
  },
  {
    type: 'function' as const,
    name: 'adjust_stock',
    description: 'Propose adjusting inventory quantity for a physical product in the catalog.',
    parameters: {
      type: 'object',
      properties: {
        itemId: { type: 'string', description: 'Firestore ID of the catalog product.' },
        itemName: { type: 'string', description: 'Product name.' },
        delta: {
          type: 'number',
          description: 'Change in stock units (positive to restock, negative to deduct).',
        },
        reason: { type: 'string', description: 'Reason for the stock adjustment.' },
      },
      required: ['itemId', 'itemName', 'delta', 'reason'],
    },
  },
  {
    type: 'function' as const,
    name: 'create_client',
    description: 'Propose adding a new client record to the Clients directory.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Contact full name.' },
        company: { type: 'string', description: 'Company or studio name.' },
        email: { type: 'string', description: 'Client email address.' },
        phone: { type: 'string', description: 'Client phone number.' },
        notes: { type: 'string', description: 'Optional account notes.' },
      },
      required: ['name', 'company'],
    },
  },
  {
    type: 'function' as const,
    name: 'add_catalog_item',
    description: 'Propose adding a new product SKU or service offering to the unified catalog.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Item or service name.' },
        sku: { type: 'string', description: 'SKU or service code.' },
        type: { type: 'string', enum: ['product', 'service'] },
        category: { type: 'string', description: 'Category name.' },
        unitPrice: { type: 'number', description: 'Selling price per unit.' },
        unitCost: { type: 'number', description: 'Internal cost per unit.' },
        billingUnit: {
          type: 'string',
          enum: ['unit', 'hour', 'project', 'retainer'],
        },
        stockQty: { type: 'number', description: 'Starting stock quantity for products.' },
        reorderThreshold: { type: 'number', description: 'Low-stock warning threshold.' },
      },
      required: ['name', 'sku', 'type', 'category', 'unitPrice', 'unitCost', 'billingUnit'],
    },
  },
];

const RequestSchema = z.object({
  prompt: z.string().trim().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(4000),
      }),
    )
    .max(20)
    .optional(),
  workspaceContext: z.record(z.string(), z.unknown()).optional(),
});

function summarizeProposal(name: string, args: Record<string, unknown>): string {
  switch (name) {
    case 'create_order': {
      const items = Array.isArray(args.lineItems) ? args.lineItems : [];
      const total = items.reduce(
        (acc, item) =>
          acc +
          Number((item as Record<string, unknown>).quantity || 0) *
            Number((item as Record<string, unknown>).unitPrice || 0),
        0,
      );
      return `Create ${String(args.orderType ?? 'hybrid')} order for ${String(args.clientName ?? 'client')} ($${total.toFixed(2)})`;
    }
    case 'update_order_status':
      return `Set order ${String(args.orderNumber ?? '')} to ${String(args.newStatus ?? '').replace('_', ' ')}`;
    case 'create_invoice':
      return `Create ${String(args.status ?? 'draft')} invoice for ${String(args.clientName ?? 'client')} ($${Number(args.amount || 0).toFixed(2)})`;
    case 'record_payment':
      return `Record $${Number(args.amount || 0).toFixed(2)} ${String(args.paymentMethod ?? '')} payment on ${String(args.invoiceNumber ?? '')}`;
    case 'log_expense':
      return `Log ${String(args.category ?? 'Operations')} expense: ${String(args.description ?? '')} ($${Number(args.amount || 0).toFixed(2)})`;
    case 'adjust_stock': {
      const delta = Number(args.delta || 0);
      return `${delta >= 0 ? 'Restock' : 'Deduct'} ${Math.abs(delta)} units of ${String(args.itemName ?? 'item')}`;
    }
    case 'create_client':
      return `Add client ${String(args.name ?? '')} (${String(args.company ?? '')})`;
    case 'add_catalog_item':
      return `Add ${String(args.type ?? 'item')} "${String(args.name ?? '')}" at $${Number(args.unitPrice || 0).toFixed(2)}`;
    default:
      return `Apply ${name}`;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/assistant', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error:
          'Gemini API key is not configured. Please verify GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const parsed = RequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid assistant request payload.' });
      return;
    }

    const { prompt, history = [], workspaceContext = {} } = parsed.data;
    const today = new Date().toISOString().slice(0, 10);

    const systemInstruction = [
      'You are TradeDesk AI, a concise, accurate business operations co-pilot for a hybrid product and service business.',
      `Today's date is ${today}.`,
      'You operate in approval-gated co-pilot mode: you NEVER modify records directly. Whenever the user asks to create, update, record, log, or adjust any business record (orders, order status, invoices, payments, expenses, stock, clients, or catalog items), call the matching function tool so the UI presents an approval card for the user to confirm.',
      'For questions, analytics summaries, overdue reviews, cash flow explanations, or drafting client messages, answer directly with concrete numbers from the provided workspace snapshot.',
      'Keep replies crisp, structured, and executive-ready (short paragraphs or brief bullets). Reference exact order/invoice numbers and client names when available.',
      'When calling a function tool, also include a brief helpful note explaining what action cards you proposed and remind the user to click Approve & Apply to commit the changes.',
      'Current workspace snapshot (JSON):',
      JSON.stringify(workspaceContext),
    ].join('\n\n');

    const transcriptText =
      history.length > 0
        ? history
            .slice(-10)
            .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`)
            .join('\n') + `\nUser: ${prompt}`
        : prompt;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: transcriptText,
        system_instruction: systemInstruction,
        tools: ASSISTANT_TOOLS,
        store: false,
      });

      const functionCalls = (interaction.steps ?? []).filter(
        (step): step is Extract<typeof step, { type: 'function_call' }> =>
          step.type === 'function_call',
      );

      const proposals = functionCalls.map((call, idx) => {
        const rawArgs =
          call.arguments && typeof call.arguments === 'object'
            ? (call.arguments as Record<string, unknown>)
            : {};
        return {
          id: call.id || `prop_${Date.now()}_${idx}`,
          actionType: call.name,
          summary: summarizeProposal(call.name, rawArgs),
          payload: rawArgs,
          status: 'pending' as const,
        };
      });

      let reply = interaction.output_text?.trim() || '';
      if (!reply && proposals.length > 0) {
        reply =
          proposals.length === 1
            ? `I have prepared a proposed action below: ${proposals[0].summary}. Review the details and click Approve & Apply to commit it to your workspace.`
            : `I have prepared ${proposals.length} proposed actions below. Review each card and click Approve & Apply on the changes you would like to commit.`;
      } else if (!reply) {
        reply = 'I reviewed your workspace data. Could you clarify what you would like to inspect or update?';
      }

      res.json({ reply, proposals });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unexpected Gemini API error.';
      console.error('Assistant error:', message);
      if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'AI quota limit reached. Please wait a moment or check your billing key in Settings > Secrets.',
        });
        return;
      }
      if (message.includes('403') || message.includes('API_KEY_INVALID')) {
        res.status(403).json({
          error: 'Invalid or unauthorized Gemini API key. Please check Settings > Secrets.',
        });
        return;
      }
      res.status(502).json({ error: `Unable to reach AI assistant: ${message}` });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TradeDesk AI server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
