import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AdjustmentType,
  AgencyFinancialSettings,
  CollectionMode,
  CommissionStatus,
  FinanceStatePayload,
  FinancialAuditLog,
  Invoice,
  InvoiceLineItem,
  PartnerPayoutStatus,
  PaymentAccountDetails,
  PaymentAdjustment,
  PaymentAmountType,
  PaymentCategoryConfig,
  PaymentMethod,
  PaymentRecipient,
  PaymentReminder,
  PaymentTemplate,
  PaymentTemplateCategory,
  PaymentTemplateItem,
  PaymentTransaction,
  Receipt,
  StudentPaymentItem,
  StudentPaymentPlan,
  SupportedCurrency,
  UniversityCommissionRecord,
} from '../src/types/finance.ts';

export interface FinanceActor {
  userId: string;
  userName: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'counsellor_finance.db');

let dbInstance: DatabaseSync | null = null;

function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function getTodayDateISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function getFinanceDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  seedInitialAgencies(db);
  dbInstance = db;
  return db;
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS agency_financial_settings (
      agency_id TEXT PRIMARY KEY,
      agency_name TEXT NOT NULL,
      agency_logo_text TEXT NOT NULL,
      agency_address TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      default_currency TEXT NOT NULL,
      invoice_prefix TEXT NOT NULL,
      receipt_prefix TEXT NOT NULL,
      payment_instructions TEXT NOT NULL,
      footer_thank_you_note TEXT NOT NULL,
      enabled_payment_methods_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS document_sequences (
      agency_id TEXT NOT NULL,
      seq_type TEXT NOT NULL,
      year INTEGER NOT NULL,
      last_value INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (agency_id, seq_type, year)
    );

    CREATE TABLE IF NOT EXISTS payment_categories (
      id TEXT PRIMARY KEY,
      agency_id TEXT NOT NULL,
      name TEXT NOT NULL,
      group_type TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS payment_templates (
      id TEXT PRIMARY KEY,
      agency_id TEXT NOT NULL,
      name TEXT NOT NULL,
      destination_country TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_template_items (
      id TEXT PRIMARY KEY,
      template_id TEXT NOT NULL,
      agency_id TEXT NOT NULL,
      item_name TEXT NOT NULL,
      description TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL,
      payment_type TEXT NOT NULL,
      payment_recipient TEXT NOT NULL,
      collection_mode TEXT NOT NULL,
      suggested_stage TEXT NOT NULL,
      due_date_rule TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS student_payment_plans (
      id TEXT PRIMARY KEY,
      agency_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      application_id TEXT,
      destination_country TEXT NOT NULL,
      plan_title TEXT NOT NULL,
      applied_template_snapshots_json TEXT NOT NULL,
      notes TEXT,
      created_by_id TEXT NOT NULL,
      created_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS student_payment_items (
      id TEXT PRIMARY KEY,
      agency_id TEXT NOT NULL,
      plan_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      application_id TEXT,
      destination_country TEXT NOT NULL,
      source_template_id TEXT,
      source_template_name TEXT,
      category TEXT NOT NULL,
      item_name TEXT NOT NULL,
      description TEXT NOT NULL,
      expected_amount REAL NOT NULL,
      currency TEXT NOT NULL,
      payment_type TEXT NOT NULL,
      payment_recipient TEXT NOT NULL,
      collection_mode TEXT NOT NULL,
      payment_stage TEXT NOT NULL,
      due_date TEXT NOT NULL,
      cancelled INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_transactions (
      id TEXT PRIMARY KEY,
      agency_id TEXT NOT NULL,
      payment_item_id TEXT NOT NULL,
      plan_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      invoice_id TEXT,
      amount REAL NOT NULL,
      currency TEXT NOT NULL,
      original_amount REAL,
      original_currency TEXT,
      exchange_rate REAL,
      conversion_date TEXT,
      payment_date TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      payment_recipient TEXT NOT NULL,
      collection_mode TEXT NOT NULL,
      reference_number TEXT NOT NULL,
      received_by_id TEXT NOT NULL,
      received_by_name TEXT NOT NULL,
      proof_attachment_name TEXT,
      notes TEXT,
      idempotency_key TEXT,
      created_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_tx_idempotency
      ON payment_transactions (agency_id, idempotency_key)
      WHERE idempotency_key IS NOT NULL;

    CREATE TABLE IF NOT EXISTS payment_adjustments (
      id TEXT PRIMARY KEY,
      agency_id TEXT NOT NULL,
      payment_item_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      transaction_id TEXT,
      adjustment_type TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL,
      reason TEXT NOT NULL,
      approved_by_id TEXT NOT NULL,
      approved_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      agency_id TEXT NOT NULL,
      invoice_number TEXT NOT NULL,
      student_id TEXT NOT NULL,
      student_name TEXT NOT NULL,
      destination_country TEXT NOT NULL,
      plan_id TEXT,
      payment_item_id TEXT,
      payment_description TEXT NOT NULL,
      total_amount REAL NOT NULL,
      currency TEXT NOT NULL,
      issue_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      payment_instructions TEXT NOT NULL,
      voided INTEGER NOT NULL DEFAULT 0,
      created_by_id TEXT NOT NULL,
      created_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS receipts (
      id TEXT PRIMARY KEY,
      agency_id TEXT NOT NULL,
      receipt_number TEXT NOT NULL,
      document_kind TEXT NOT NULL,
      transaction_id TEXT NOT NULL,
      invoice_id TEXT,
      payment_item_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      student_name TEXT NOT NULL,
      destination_country TEXT NOT NULL,
      payment_description TEXT NOT NULL,
      amount_received REAL NOT NULL,
      currency TEXT NOT NULL,
      payment_date TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      transaction_reference TEXT NOT NULL,
      payment_recipient TEXT NOT NULL,
      collection_mode TEXT NOT NULL,
      received_by_name TEXT NOT NULL,
      remaining_balance_at_issue REAL NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_reminders (
      id TEXT PRIMARY KEY,
      agency_id TEXT NOT NULL,
      payment_item_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      channel TEXT NOT NULL,
      note TEXT NOT NULL,
      linked_task_id TEXT,
      sent_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS university_commissions (
      id TEXT PRIMARY KEY,
      agency_id TEXT NOT NULL,
      application_id TEXT,
      student_id TEXT NOT NULL,
      student_name TEXT NOT NULL,
      university TEXT NOT NULL,
      country TEXT NOT NULL,
      intake TEXT NOT NULL,
      currency TEXT NOT NULL,
      tuition_fee_amount REAL NOT NULL,
      commission_rate_pct REAL NOT NULL,
      expected_commission_amount REAL NOT NULL,
      received_amount REAL NOT NULL,
      status TEXT NOT NULL,
      expected_date TEXT NOT NULL,
      received_date TEXT,
      partner_name TEXT,
      partner_payout_amount REAL NOT NULL DEFAULT 0,
      partner_payout_status TEXT NOT NULL DEFAULT 'Not Applicable',
      notes TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS financial_audit_logs (
      id TEXT PRIMARY KEY,
      agency_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      student_id TEXT,
      action TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  // Safe idempotent column migrations for existing databases
  const settingsCols = db
    .prepare('PRAGMA table_info(agency_financial_settings)')
    .all() as { name: string }[];
  const colNames = new Set(settingsCols.map((c) => c.name));
  if (!colNames.has('logo_data_url')) {
    db.exec('ALTER TABLE agency_financial_settings ADD COLUMN logo_data_url TEXT;');
  }
  if (!colNames.has('logo_mime_type')) {
    db.exec('ALTER TABLE agency_financial_settings ADD COLUMN logo_mime_type TEXT;');
  }
  if (!colNames.has('brand_color')) {
    db.exec('ALTER TABLE agency_financial_settings ADD COLUMN brand_color TEXT;');
  }
  if (!colNames.has('payment_account_details_json')) {
    db.exec('ALTER TABLE agency_financial_settings ADD COLUMN payment_account_details_json TEXT;');
  }
  if (!colNames.has('terms_and_conditions')) {
    db.exec('ALTER TABLE agency_financial_settings ADD COLUMN terms_and_conditions TEXT;');
  }

  const invoiceCols = db
    .prepare('PRAGMA table_info(invoices)')
    .all() as { name: string }[];
  const invColNames = new Set(invoiceCols.map((c) => c.name));
  if (!invColNames.has('items_json')) {
    db.exec('ALTER TABLE invoices ADD COLUMN items_json TEXT;');
  }
  if (!invColNames.has('payment_item_ids_json')) {
    db.exec('ALTER TABLE invoices ADD COLUMN payment_item_ids_json TEXT;');
  }
}

function runTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback errors
    }
    throw err;
  }
}

function nextDocumentNumber(
  db: DatabaseSync,
  agencyId: string,
  seqType: 'invoice' | 'receipt' | 'ack',
  prefix: string
): string {
  const year = new Date().getFullYear();
  const existing = db
    .prepare(
      'SELECT last_value FROM document_sequences WHERE agency_id = ? AND seq_type = ? AND year = ?'
    )
    .get(agencyId, seqType, year) as { last_value: number } | undefined;

  const nextVal = (existing?.last_value || 0) + 1;
  db.prepare(
    `INSERT INTO document_sequences (agency_id, seq_type, year, last_value)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(agency_id, seq_type, year) DO UPDATE SET last_value = excluded.last_value`
  ).run(agencyId, seqType, year, nextVal);

  return `${prefix}-${year}-${String(nextVal).padStart(5, '0')}`;
}

function appendAudit(
  db: DatabaseSync,
  params: {
    agencyId: string;
    actor: FinanceActor;
    entityType: FinancialAuditLog['entityType'];
    entityId: string;
    studentId?: string;
    action: string;
    details: string;
  }
) {
  db.prepare(
    `INSERT INTO financial_audit_logs (
      id, agency_id, actor_id, actor_name, entity_type, entity_id, student_id, action, details, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    makeId('faud'),
    params.agencyId,
    params.actor.userId,
    params.actor.userName,
    params.entityType,
    params.entityId,
    params.studentId ?? null,
    params.action,
    params.details,
    new Date().toISOString()
  );
}

function computeItemFinancialBalance(db: DatabaseSync, agencyId: string, paymentItemId: string) {
  const itemRow = db
    .prepare('SELECT * FROM student_payment_items WHERE id = ? AND agency_id = ?')
    .get(paymentItemId, agencyId) as Record<string, unknown> | undefined;
  if (!itemRow) {
    throw new Error('Payment item not found for this agency.');
  }

  const txRows = db
    .prepare('SELECT amount FROM payment_transactions WHERE payment_item_id = ? AND agency_id = ?')
    .all(paymentItemId, agencyId) as { amount: number }[];
  const adjRows = db
    .prepare('SELECT adjustment_type, amount FROM payment_adjustments WHERE payment_item_id = ? AND agency_id = ?')
    .all(paymentItemId, agencyId) as { adjustment_type: AdjustmentType; amount: number }[];

  const grossExpected = roundMoney(Number(itemRow.expected_amount) || 0);
  const discounts = roundMoney(
    adjRows
      .filter((a) => a.adjustment_type === 'Discount' || a.adjustment_type === 'Waiver')
      .reduce((sum, a) => sum + Number(a.amount || 0), 0)
  );
  const corrections = roundMoney(
    adjRows
      .filter((a) => a.adjustment_type === 'Correction')
      .reduce((sum, a) => sum + Number(a.amount || 0), 0)
  );
  const netExpected = Math.max(0, roundMoney(grossExpected - discounts + corrections));

  const grossCollected = roundMoney(
    txRows.reduce((sum, t) => sum + Number(t.amount || 0), 0)
  );
  const refunds = roundMoney(
    adjRows
      .filter((a) => a.adjustment_type === 'Refund')
      .reduce((sum, a) => sum + Number(a.amount || 0), 0)
  );
  const netCollected = Math.max(0, roundMoney(grossCollected - refunds));
  const remainingBalance = Math.max(0, roundMoney(netExpected - netCollected));

  return {
    itemRow,
    grossExpected,
    netExpected,
    grossCollected,
    refunds,
    netCollected,
    remainingBalance,
  };
}

function seedInitialAgencies(db: DatabaseSync) {
  const countRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM agency_financial_settings')
    .get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const now = new Date().toISOString();
  const today = getTodayDateISO();

  runTransaction(db, () => {
    // 1. Primary Agency: org-meridian-01
    const meridianId = 'org-meridian-01';
    db.prepare(
      `INSERT INTO agency_financial_settings (
        agency_id, agency_name, agency_logo_text, agency_address, contact_email, contact_phone,
        default_currency, invoice_prefix, receipt_prefix, payment_instructions, footer_thank_you_note,
        enabled_payment_methods_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      meridianId,
      'Meridian Global Education',
      'MGE',
      '420 Linking Road, Bandra West, Mumbai 400050',
      'accounts@meridianglobal.edu',
      '+91 22 4890 1200',
      'GBP',
      'INV',
      'REC',
      'Bank Wire / bKash / Card accepted. Reference your Invoice Number and Student ID on every transfer.',
      'Thank you for choosing Meridian Global Education. Official computer-generated financial document.',
      JSON.stringify(['Cash', 'Bank Transfer', 'bKash', 'Nagad', 'Card', 'Other']),
      now
    );

    const insertCategory = db.prepare(
      'INSERT INTO payment_categories (id, agency_id, name, group_type, active) VALUES (?, ?, ?, ?, 1)'
    );
    const categories: [string, string, PaymentTemplateCategory][] = [
      ['cat-doc-ver', 'Document Verification & Attestation', 'Document Payment'],
      ['cat-doc-tra', 'Translation & Notarization', 'Document Payment'],
      ['cat-svc-con', 'Agency Counselling & Retainer Fee', 'Agency Service Charge'],
      ['cat-svc-vis', 'Visa File Processing Service Fee', 'Agency Service Charge'],
      ['cat-ext-uni', 'University Tuition & CAS Deposit', 'External Payment'],
      ['cat-ext-emb', 'Embassy Visa & Biometric Fee', 'External Payment'],
      ['cat-ext-ins', 'Health Insurance / OSHC', 'External Payment'],
    ];
    for (const [id, name, groupType] of categories) {
      insertCategory.run(id, meridianId, name, groupType);
    }

    const insertTpl = db.prepare(
      `INSERT INTO payment_templates (
        id, agency_id, name, destination_country, category, description, active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
    );
    const insertTplItem = db.prepare(
      `INSERT INTO payment_template_items (
        id, template_id, agency_id, item_name, description, amount, currency, payment_type,
        payment_recipient, collection_mode, suggested_stage, due_date_rule, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    // UK Document Template
    insertTpl.run(
      'ftpl-uk-docs',
      meridianId,
      'UK Document & Compliance Fee Pack',
      'United Kingdom',
      'Document Payment',
      'Standard UK document translation, notary verification, and credential check schedule.',
      now,
      now
    );
    insertTplItem.run(
      'ftpli-uk-1',
      'ftpl-uk-docs',
      meridianId,
      'Academic Transcript Notary & Certification',
      'Notarized verification of Bachelor transcripts and degree certificates.',
      5500,
      'BDT',
      'Fixed',
      'Consultancy / Agency',
      'Collected by Agency',
      'Application Prep',
      '+7 days',
      1
    );
    insertTplItem.run(
      'ftpli-uk-2',
      'ftpl-uk-docs',
      meridianId,
      'TB Medical Clearance & Certificate Admin',
      'Approved UKVI TB screening booking coordination.',
      120,
      'GBP',
      'Variable',
      'Other Third Party',
      'Paid Directly by Student to Provider',
      'CAS / Visa Prep',
      '+14 days',
      2
    );

    // Agency Service Charge Template
    insertTpl.run(
      'ftpl-agency-std',
      meridianId,
      'Standard Overseas Admissions & Visa Service Package',
      'United Kingdom',
      'Agency Service Charge',
      'Consultancy advisory, SOP editing, university submission, and UKVI visa lodgement service fees.',
      now,
      now
    );
    insertTplItem.run(
      'ftpli-ag-1',
      'ftpl-agency-std',
      meridianId,
      'Admission Registration & File Opening Fee',
      'Initial agency retainer covering shortlist and up to 5 university submissions.',
      25000,
      'BDT',
      'Fixed',
      'Consultancy / Agency',
      'Collected by Agency',
      'Registration',
      'Immediate',
      1
    );
    insertTplItem.run(
      'ftpli-ag-2',
      'ftpl-agency-std',
      meridianId,
      'Visa Filing & Interview Preparation Fee',
      'Payable upon receipt of unconditional offer / CAS issuance.',
      35000,
      'BDT',
      'Fixed',
      'Consultancy / Agency',
      'Collected by Agency',
      'Offer & Visa',
      '+14 days',
      2
    );

    // UK External Payments Template
    insertTpl.run(
      'ftpl-uk-ext',
      meridianId,
      'UK University CAS Deposit & UKVI Visa Fees',
      'United Kingdom',
      'External Payment',
      'Direct-to-university CAS deposit, IHS surcharge, and UKVI visa fee.',
      now,
      now
    );
    insertTplItem.run(
      'ftpli-ukx-1',
      'ftpl-uk-ext',
      meridianId,
      'University CAS Tuition Deposit',
      'Initial tuition deposit payable to university to unlock CAS.',
      2000,
      'GBP',
      'Variable',
      'University',
      'Paid Directly by Student to Provider',
      'Offer Acceptance',
      '+14 days',
      1
    );
    insertTplItem.run(
      'ftpli-ukx-2',
      'ftpl-uk-ext',
      meridianId,
      'UKVI Student Visa & IHS Surcharge',
      'Official Home Office immigration health surcharge and visa fee.',
      1266,
      'GBP',
      'Variable',
      'Embassy / Government',
      'Paid Directly by Student to Provider',
      'Visa Submission',
      '+30 days',
      2
    );

    // Australia Template
    insertTpl.run(
      'ftpl-aus-pack',
      meridianId,
      'Australia Admissions, OSHC & Subclass 500 Pack',
      'Australia',
      'External Payment',
      'Overseas Student Health Cover, university tuition deposit, and DHA visa lodgement fee.',
      now,
      now
    );
    insertTplItem.run(
      'ftpli-aus-1',
      'ftpl-aus-pack',
      meridianId,
      'GTE / Genuine Student Compliance Review',
      'Agency financial verification & GTE dossier preparation.',
      28000,
      'BDT',
      'Fixed',
      'Consultancy / Agency',
      'Collected by Agency',
      'Application Prep',
      '+7 days',
      1
    );
    insertTplItem.run(
      'ftpli-aus-2',
      'ftpl-aus-pack',
      meridianId,
      'Allianz OSHC Health Insurance (24 Months)',
      'Mandatory Overseas Student Health Cover for Subclass 500 CoE.',
      1420,
      'AUD',
      'Variable',
      'Insurance Provider',
      'Collected by Agency',
      'Offer Acceptance',
      '+14 days',
      2
    );
    insertTplItem.run(
      'ftpli-aus-3',
      'ftpl-aus-pack',
      meridianId,
      'DHA Subclass 500 Student Visa Lodgement',
      'Australian Government visa application charge.',
      1600,
      'AUD',
      'Fixed',
      'Embassy / Government',
      'Paid Directly by Student to Provider',
      'Visa Stage',
      '+30 days',
      3
    );

    // Canada Template
    insertTpl.run(
      'ftpl-ca-pack',
      meridianId,
      'Canada Undergraduate / Study Permit Fee Pack',
      'Canada',
      'Agency Service Charge',
      'OUAC / University filing, GIC coordination, and study permit service fees.',
      now,
      now
    );
    insertTplItem.run(
      'ftpli-ca-1',
      'ftpl-ca-pack',
      meridianId,
      'Canada Advisory & OUAC Submission Fee',
      'Consultancy processing for up to 4 Canadian institutions.',
      450,
      'CAD',
      'Fixed',
      'Consultancy / Agency',
      'Collected by Agency',
      'Application Stage',
      '+7 days',
      1
    );
    insertTplItem.run(
      'ftpli-ca-2',
      'ftpl-ca-pack',
      meridianId,
      'IRCC Study Permit & Biometrics Fee',
      'Government of Canada permit processing and biometrics fee.',
      235,
      'CAD',
      'Fixed',
      'Embassy / Government',
      'Paid Directly by Student to Provider',
      'Visa Stage',
      '+21 days',
      2
    );

    // --- Seed Student Payment Plans & Items for Existing Students ---
    const insertPlan = db.prepare(
      `INSERT INTO student_payment_plans (
        id, agency_id, student_id, application_id, destination_country, plan_title,
        applied_template_snapshots_json, notes, created_by_id, created_by_name, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertItem = db.prepare(
      `INSERT INTO student_payment_items (
        id, agency_id, plan_id, student_id, application_id, destination_country,
        source_template_id, source_template_name, category, item_name, description,
        expected_amount, currency, payment_type, payment_recipient, collection_mode,
        payment_stage, due_date, cancelled, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    );

    // Aarav Sharma (CW-2026-001) - UK
    insertPlan.run(
      'plan-aarav-uk',
      meridianId,
      'CW-2026-001',
      'APP-2026-001',
      'United Kingdom',
      'UK MSc Data Science Complete Fee Schedule',
      JSON.stringify([
        {
          templateId: 'ftpl-agency-std',
          templateName: 'Standard Overseas Admissions & Visa Service Package',
          category: 'Agency Service Charge',
          capturedAt: `${addDaysISO(-25)}T10:00:00Z`,
        },
        {
          templateId: 'ftpl-uk-ext',
          templateName: 'UK University CAS Deposit & UKVI Visa Fees',
          category: 'External Payment',
          capturedAt: `${addDaysISO(-25)}T10:00:00Z`,
        },
      ]),
      'Includes agency service instalments and Manchester CAS deposit.',
      'usr-ananya',
      'Ananya Verma',
      `${addDaysISO(-25)}T10:00:00Z`,
      now
    );

    // Item 1: Paid
    insertItem.run(
      'pitem-101',
      meridianId,
      'plan-aarav-uk',
      'CW-2026-001',
      'APP-2026-001',
      'United Kingdom',
      'ftpl-agency-std',
      'Standard Overseas Admissions & Visa Service Package',
      'Agency Service Charge',
      'Admission Registration & File Opening Fee',
      'Initial agency retainer covering shortlist and University of Manchester submission.',
      25000,
      'BDT',
      'Fixed',
      'Consultancy / Agency',
      'Collected by Agency',
      'Registration',
      addDaysISO(-20),
      `${addDaysISO(-25)}T10:00:00Z`,
      `${addDaysISO(-19)}T11:00:00Z`
    );

    // Item 2: Partially Paid (15,000 paid of 35,000, due today)
    insertItem.run(
      'pitem-102',
      meridianId,
      'plan-aarav-uk',
      'CW-2026-001',
      'APP-2026-001',
      'United Kingdom',
      'ftpl-agency-std',
      'Standard Overseas Admissions & Visa Service Package',
      'Agency Service Charge',
      'Visa Filing & Interview Preparation Fee',
      'Payable upon conditional offer conversion and CAS preparation.',
      35000,
      'BDT',
      'Fixed',
      'Consultancy / Agency',
      'Collected by Agency',
      'Offer & Visa',
      today,
      `${addDaysISO(-25)}T10:00:00Z`,
      `${addDaysISO(-5)}T14:20:00Z`
    );

    // Item 3: External Direct-to-University CAS deposit (Upcoming GBP 2,000)
    insertItem.run(
      'pitem-103',
      meridianId,
      'plan-aarav-uk',
      'CW-2026-001',
      'APP-2026-001',
      'United Kingdom',
      'ftpl-uk-ext',
      'UK University CAS Deposit & UKVI Visa Fees',
      'External Payment',
      'University CAS Tuition Deposit (Manchester)',
      'Direct wire to University of Manchester for CAS issuance.',
      2000,
      'GBP',
      'Variable',
      'University',
      'Paid Directly by Student to Provider',
      'Offer Acceptance',
      addDaysISO(10),
      `${addDaysISO(-25)}T10:00:00Z`,
      `${addDaysISO(-25)}T10:00:00Z`
    );

    // Priya Nair (CW-2026-002) - Australia (Overdue item!)
    insertPlan.run(
      'plan-priya-aus',
      meridianId,
      'CW-2026-002',
      'APP-2026-003',
      'Australia',
      'Australia Melbourne GTE & OSHC Plan',
      JSON.stringify([
        {
          templateId: 'ftpl-aus-pack',
          templateName: 'Australia Admissions, OSHC & Subclass 500 Pack',
          category: 'External Payment',
          capturedAt: `${addDaysISO(-14)}T11:30:00Z`,
        },
      ]),
      'GTE financial review and OSHC cover.',
      'usr-ananya',
      'Ananya Verma',
      `${addDaysISO(-14)}T11:30:00Z`,
      now
    );

    // Item 4: Overdue (due 4 days ago!)
    insertItem.run(
      'pitem-201',
      meridianId,
      'plan-priya-aus',
      'CW-2026-002',
      'APP-2026-003',
      'Australia',
      'ftpl-aus-pack',
      'Australia Admissions, OSHC & Subclass 500 Pack',
      'Document Payment',
      'GTE / Genuine Student Compliance Review',
      'Sponsor FD verification and Genuine Student dossier preparation.',
      28000,
      'BDT',
      'Fixed',
      'Consultancy / Agency',
      'Collected by Agency',
      'Application Prep',
      addDaysISO(-4),
      `${addDaysISO(-14)}T11:30:00Z`,
      `${addDaysISO(-14)}T11:30:00Z`
    );

    // Item 5: AUD OSHC Collected by Agency (Upcoming)
    insertItem.run(
      'pitem-202',
      meridianId,
      'plan-priya-aus',
      'CW-2026-002',
      'APP-2026-003',
      'Australia',
      'ftpl-aus-pack',
      'Australia Admissions, OSHC & Subclass 500 Pack',
      'External Payment',
      'Allianz OSHC Health Insurance (24 Months)',
      'Mandatory student health cover collected by agency on behalf of Allianz.',
      1420,
      'AUD',
      'Variable',
      'Insurance Provider',
      'Collected by Agency',
      'Offer Acceptance',
      addDaysISO(12),
      `${addDaysISO(-14)}T11:30:00Z`,
      `${addDaysISO(-14)}T11:30:00Z`
    );

    // Daniel Okafor (CW-2026-003) - Canada
    insertPlan.run(
      'plan-daniel-ca',
      meridianId,
      'CW-2026-003',
      null,
      'Canada',
      'Canada Waterloo / Toronto Application Plan',
      JSON.stringify([
        {
          templateId: 'ftpl-ca-pack',
          templateName: 'Canada Undergraduate / Study Permit Fee Pack',
          category: 'Agency Service Charge',
          capturedAt: `${addDaysISO(-10)}T09:00:00Z`,
        },
      ]),
      'Undergraduate Engineering filing plan.',
      'usr-ananya',
      'Ananya Verma',
      `${addDaysISO(-10)}T09:00:00Z`,
      now
    );

    insertItem.run(
      'pitem-301',
      meridianId,
      'plan-daniel-ca',
      'CW-2026-003',
      null,
      'Canada',
      'ftpl-ca-pack',
      'Canada Undergraduate / Study Permit Fee Pack',
      'Agency Service Charge',
      'Canada Advisory & OUAC Submission Fee',
      'Consultancy filing fee for Canadian universities.',
      450,
      'CAD',
      'Fixed',
      'Consultancy / Agency',
      'Collected by Agency',
      'Application Stage',
      addDaysISO(-3),
      `${addDaysISO(-10)}T09:00:00Z`,
      `${addDaysISO(-4)}T12:00:00Z`
    );

    // Zainab Al-Mansoor (CW-2026-004) - UK Enrolled (Fully Paid + University Paid Direct)
    insertPlan.run(
      'plan-zainab-uk',
      meridianId,
      'CW-2026-004',
      'APP-2026-004',
      'United Kingdom',
      'UCL MSc Urban Design Settlement Plan',
      JSON.stringify([
        {
          templateId: 'ftpl-agency-std',
          templateName: 'Standard Overseas Admissions & Visa Service Package',
          category: 'Agency Service Charge',
          capturedAt: `${addDaysISO(-40)}T10:00:00Z`,
        },
      ]),
      'Completed student fee settlement prior to enrolment.',
      'usr-ananya',
      'Ananya Verma',
      `${addDaysISO(-40)}T10:00:00Z`,
      now
    );

    insertItem.run(
      'pitem-401',
      meridianId,
      'plan-zainab-uk',
      'CW-2026-004',
      'APP-2026-004',
      'United Kingdom',
      'ftpl-agency-std',
      'Standard Overseas Admissions & Visa Service Package',
      'Agency Service Charge',
      'Full Admissions & UKVI Visa Advisory Package',
      'Bundled agency service package for UCL application and UKVI Tier 4 visa.',
      750,
      'GBP',
      'Fixed',
      'Consultancy / Agency',
      'Collected by Agency',
      'Enrolment Complete',
      addDaysISO(-15),
      `${addDaysISO(-40)}T10:00:00Z`,
      `${addDaysISO(-16)}T10:00:00Z`
    );

    insertItem.run(
      'pitem-402',
      meridianId,
      'plan-zainab-uk',
      'CW-2026-004',
      'APP-2026-004',
      'United Kingdom',
      'ftpl-uk-ext',
      'UK University CAS Deposit & UKVI Visa Fees',
      'External Payment',
      'UCL Tuition Deposit (Direct Wire)',
      'Paid directly by Zainab to UCL Student Finance.',
      3000,
      'GBP',
      'Variable',
      'University',
      'Paid Directly by Student to Provider',
      'Offer Acceptance',
      addDaysISO(-25),
      `${addDaysISO(-40)}T10:00:00Z`,
      `${addDaysISO(-26)}T15:00:00Z`
    );

    // --- Seed Invoices ---
    const insertInv = db.prepare(
      `INSERT INTO invoices (
        id, agency_id, invoice_number, student_id, student_name, destination_country,
        plan_id, payment_item_id, payment_description, total_amount, currency,
        issue_date, due_date, payment_instructions, voided, created_by_id, created_by_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
    );

    const inv1 = nextDocumentNumber(db, meridianId, 'invoice', 'INV');
    insertInv.run(
      'inv-101',
      meridianId,
      inv1,
      'CW-2026-001',
      'Aarav Sharma',
      'United Kingdom',
      'plan-aarav-uk',
      'pitem-101',
      'Admission Registration & File Opening Fee',
      25000,
      'BDT',
      addDaysISO(-25),
      addDaysISO(-20),
      'Pay via bKash Merchant or Bank Transfer citing invoice reference.',
      'usr-ananya',
      'Ananya Verma',
      `${addDaysISO(-25)}T10:05:00Z`
    );

    const inv2 = nextDocumentNumber(db, meridianId, 'invoice', 'INV');
    insertInv.run(
      'inv-102',
      meridianId,
      inv2,
      'CW-2026-001',
      'Aarav Sharma',
      'United Kingdom',
      'plan-aarav-uk',
      'pitem-102',
      'Visa Filing & Interview Preparation Fee',
      35000,
      'BDT',
      addDaysISO(-12),
      today,
      'Remaining balance due upon CAS preparation.',
      'usr-ananya',
      'Ananya Verma',
      `${addDaysISO(-12)}T09:00:00Z`
    );

    const inv3 = nextDocumentNumber(db, meridianId, 'invoice', 'INV');
    insertInv.run(
      'inv-201',
      meridianId,
      inv3,
      'CW-2026-002',
      'Priya Nair',
      'Australia',
      'plan-priya-aus',
      'pitem-201',
      'GTE / Genuine Student Compliance Review',
      28000,
      'BDT',
      addDaysISO(-14),
      addDaysISO(-4),
      'Immediate settlement requested ahead of University of Melbourne deadline.',
      'usr-ananya',
      'Ananya Verma',
      `${addDaysISO(-14)}T11:35:00Z`
    );

    const inv4 = nextDocumentNumber(db, meridianId, 'invoice', 'INV');
    insertInv.run(
      'inv-401',
      meridianId,
      inv4,
      'CW-2026-004',
      'Zainab Al-Mansoor',
      'United Kingdom',
      'plan-zainab-uk',
      'pitem-401',
      'Full Admissions & UKVI Visa Advisory Package',
      750,
      'GBP',
      addDaysISO(-35),
      addDaysISO(-15),
      'International GBP SWIFT wire to Meridian Global Education.',
      'usr-ananya',
      'Ananya Verma',
      `${addDaysISO(-35)}T10:00:00Z`
    );

    // --- Seed Transactions & Immutable Sequential Receipts ---
    const insertTx = db.prepare(
      `INSERT INTO payment_transactions (
        id, agency_id, payment_item_id, plan_id, student_id, invoice_id, amount, currency,
        original_amount, original_currency, exchange_rate, conversion_date,
        payment_date, payment_method, payment_recipient, collection_mode, reference_number,
        received_by_id, received_by_name, proof_attachment_name, notes, idempotency_key, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertRec = db.prepare(
      `INSERT INTO receipts (
        id, agency_id, receipt_number, document_kind, transaction_id, invoice_id, payment_item_id,
        student_id, student_name, destination_country, payment_description, amount_received,
        currency, payment_date, payment_method, transaction_reference, payment_recipient,
        collection_mode, received_by_name, remaining_balance_at_issue, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    // Tx 1: Aarav paid pitem-101 in full (25,000 BDT)
    const rec1 = nextDocumentNumber(db, meridianId, 'receipt', 'REC');
    insertTx.run(
      'tx-101',
      meridianId,
      'pitem-101',
      'plan-aarav-uk',
      'CW-2026-001',
      'inv-101',
      25000,
      'BDT',
      null,
      null,
      null,
      null,
      addDaysISO(-19),
      'bKash',
      'Consultancy / Agency',
      'Collected by Agency',
      'BKX-901284',
      'usr-ananya',
      'Ananya Verma',
      'bkash_slip_101.png',
      'Full registration fee settled via bKash.',
      'seed-tx-101',
      `${addDaysISO(-19)}T11:00:00Z`
    );
    insertRec.run(
      'rec-101',
      meridianId,
      rec1,
      'Receipt',
      'tx-101',
      'inv-101',
      'pitem-101',
      'CW-2026-001',
      'Aarav Sharma',
      'United Kingdom',
      'Admission Registration & File Opening Fee',
      25000,
      'BDT',
      addDaysISO(-19),
      'bKash',
      'BKX-901284',
      'Consultancy / Agency',
      'Collected by Agency',
      'Ananya Verma',
      0,
      `${addDaysISO(-19)}T11:00:00Z`
    );

    // Tx 2: Aarav partial payment 1 on pitem-102 (15,000 of 35,000 BDT)
    const rec2 = nextDocumentNumber(db, meridianId, 'receipt', 'REC');
    insertTx.run(
      'tx-102',
      meridianId,
      'pitem-102',
      'plan-aarav-uk',
      'CW-2026-001',
      'inv-102',
      15000,
      'BDT',
      null,
      null,
      null,
      null,
      addDaysISO(-5),
      'Bank Transfer',
      'Consultancy / Agency',
      'Collected by Agency',
      'NEFT-774102',
      'usr-vikram',
      'Vikram Nair',
      'bank_advice_102.pdf',
      'First instalment toward UKVI Visa Filing fee; 20,000 remaining.',
      'seed-tx-102',
      `${addDaysISO(-5)}T14:20:00Z`
    );
    insertRec.run(
      'rec-102',
      meridianId,
      rec2,
      'Receipt',
      'tx-102',
      'inv-102',
      'pitem-102',
      'CW-2026-001',
      'Aarav Sharma',
      'United Kingdom',
      'Visa Filing & Interview Preparation Fee (Instalment 1)',
      15000,
      'BDT',
      addDaysISO(-5),
      'Bank Transfer',
      'NEFT-774102',
      'Consultancy / Agency',
      'Collected by Agency',
      'Vikram Nair',
      20000,
      `${addDaysISO(-5)}T14:20:00Z`
    );

    // Tx 3: Daniel paid 450 CAD in full
    const rec3 = nextDocumentNumber(db, meridianId, 'receipt', 'REC');
    insertTx.run(
      'tx-301',
      meridianId,
      'pitem-301',
      'plan-daniel-ca',
      'CW-2026-003',
      null,
      450,
      'CAD',
      null,
      null,
      null,
      null,
      addDaysISO(-4),
      'Card',
      'Consultancy / Agency',
      'Collected by Agency',
      'STRIPE-CA-5591',
      'usr-ananya',
      'Ananya Verma',
      null,
      'Card settlement by father Chidi Okafor.',
      'seed-tx-301',
      `${addDaysISO(-4)}T12:00:00Z`
    );
    insertRec.run(
      'rec-301',
      meridianId,
      rec3,
      'Receipt',
      'tx-301',
      null,
      'pitem-301',
      'CW-2026-003',
      'Daniel Okafor',
      'Canada',
      'Canada Advisory & OUAC Submission Fee',
      450,
      'CAD',
      addDaysISO(-4),
      'Card',
      'STRIPE-CA-5591',
      'Consultancy / Agency',
      'Collected by Agency',
      'Ananya Verma',
      0,
      `${addDaysISO(-4)}T12:00:00Z`
    );

    // Tx 4 & 5: Zainab paid pitem-401 in 2 partial payments -> 2 separate receipts!
    const rec4 = nextDocumentNumber(db, meridianId, 'receipt', 'REC');
    insertTx.run(
      'tx-401a',
      meridianId,
      'pitem-401',
      'plan-zainab-uk',
      'CW-2026-004',
      'inv-401',
      400,
      'GBP',
      null,
      null,
      null,
      null,
      addDaysISO(-30),
      'Bank Transfer',
      'Consultancy / Agency',
      'Collected by Agency',
      'SWIFT-JO-3301',
      'usr-ananya',
      'Ananya Verma',
      null,
      'Initial 400 GBP transfer from Amman.',
      'seed-tx-401a',
      `${addDaysISO(-30)}T10:00:00Z`
    );
    insertRec.run(
      'rec-401a',
      meridianId,
      rec4,
      'Receipt',
      'tx-401a',
      'inv-401',
      'pitem-401',
      'CW-2026-004',
      'Zainab Al-Mansoor',
      'United Kingdom',
      'Full Admissions & UKVI Visa Advisory Package (Part 1)',
      400,
      'GBP',
      addDaysISO(-30),
      'Bank Transfer',
      'SWIFT-JO-3301',
      'Consultancy / Agency',
      'Collected by Agency',
      'Ananya Verma',
      350,
      `${addDaysISO(-30)}T10:00:00Z`
    );

    const rec5 = nextDocumentNumber(db, meridianId, 'receipt', 'REC');
    insertTx.run(
      'tx-401b',
      meridianId,
      'pitem-401',
      'plan-zainab-uk',
      'CW-2026-004',
      'inv-401',
      350,
      'GBP',
      null,
      null,
      null,
      null,
      addDaysISO(-16),
      'Bank Transfer',
      'Consultancy / Agency',
      'Collected by Agency',
      'SWIFT-JO-4890',
      'usr-ananya',
      'Ananya Verma',
      null,
      'Final 350 GBP settlement upon visa approval.',
      'seed-tx-401b',
      `${addDaysISO(-16)}T10:00:00Z`
    );
    insertRec.run(
      'rec-401b',
      meridianId,
      rec5,
      'Receipt',
      'tx-401b',
      'inv-401',
      'pitem-401',
      'CW-2026-004',
      'Zainab Al-Mansoor',
      'United Kingdom',
      'Full Admissions & UKVI Visa Advisory Package (Final Settlement)',
      350,
      'GBP',
      addDaysISO(-16),
      'Bank Transfer',
      'SWIFT-JO-4890',
      'Consultancy / Agency',
      'Collected by Agency',
      'Ananya Verma',
      0,
      `${addDaysISO(-16)}T10:00:00Z`
    );

    // Tx 6: Zainab paid UCL tuition deposit directly to provider -> generates ACK External Acknowledgement (never agency revenue)
    const ack1 = nextDocumentNumber(db, meridianId, 'ack', 'ACK');
    insertTx.run(
      'tx-402',
      meridianId,
      'pitem-402',
      'plan-zainab-uk',
      'CW-2026-004',
      null,
      3000,
      'GBP',
      null,
      null,
      null,
      null,
      addDaysISO(-26),
      'Bank Transfer',
      'University',
      'Paid Directly by Student to Provider',
      'UCL-FLYWIRE-9921',
      'usr-vikram',
      'Vikram Nair',
      'ucl_flywire_confirmation.pdf',
      'Student paid UCL tuition deposit directly via Flywire; recorded for CAS compliance.',
      'seed-tx-402',
      `${addDaysISO(-26)}T15:00:00Z`
    );
    insertRec.run(
      'rec-402',
      meridianId,
      ack1,
      'External Acknowledgement',
      'tx-402',
      null,
      'pitem-402',
      'CW-2026-004',
      'Zainab Al-Mansoor',
      'United Kingdom',
      'UCL Tuition Deposit (Direct Wire)',
      3000,
      'GBP',
      addDaysISO(-26),
      'Bank Transfer',
      'UCL-FLYWIRE-9921',
      'University',
      'Paid Directly by Student to Provider',
      'Vikram Nair',
      0,
      `${addDaysISO(-26)}T15:00:00Z`
    );

    // --- Seed University Commissions & Partner Payouts ---
    const insertComm = db.prepare(
      `INSERT INTO university_commissions (
        id, agency_id, application_id, student_id, student_name, university, country, intake,
        currency, tuition_fee_amount, commission_rate_pct, expected_commission_amount, received_amount,
        status, expected_date, received_date, partner_name, partner_payout_amount, partner_payout_status,
        notes, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertComm.run(
      'comm-401',
      meridianId,
      'APP-2026-004',
      'CW-2026-004',
      'Zainab Al-Mansoor',
      'UCL (University College London)',
      'United Kingdom',
      'September 2027',
      'GBP',
      29400,
      12.5,
      3675,
      1837.5,
      'Partially Received',
      addDaysISO(20),
      addDaysISO(-3),
      'Levant Education Partners (Amman)',
      735,
      'Pending',
      '50% first-tranche commission cleared by UCL; second tranche post-census date.',
      now
    );
    insertComm.run(
      'comm-101',
      meridianId,
      'APP-2026-001',
      'CW-2026-001',
      'Aarav Sharma',
      'University of Manchester',
      'United Kingdom',
      'September 2027',
      'GBP',
      31000,
      10,
      3100,
      0,
      'Pending',
      addDaysISO(60),
      null,
      null,
      0,
      'Not Applicable',
      'Projected commission upon September enrolment confirmation.',
      now
    );

    // Seed Audit log
    appendAudit(db, {
      agencyId: meridianId,
      actor: { userId: 'usr-ananya', userName: 'Ananya Verma' },
      entityType: 'settings',
      entityId: meridianId,
      action: 'Financial Workspace Initialized',
      details: 'Initialized Meridian Global Education fee templates, student schedules, invoices, and sequential receipts.',
    });

    // 2. Isolated Second Agency: org-horizon-02 (to verify strict multi-agency isolation)
    const horizonId = 'org-horizon-02';
    db.prepare(
      `INSERT INTO agency_financial_settings (
        agency_id, agency_name, agency_logo_text, agency_address, contact_email, contact_phone,
        default_currency, invoice_prefix, receipt_prefix, payment_instructions, footer_thank_you_note,
        enabled_payment_methods_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      horizonId,
      'Horizon Overseas Advisory',
      'HOA',
      'House 14, Road 11, Banani, Dhaka 1213',
      'billing@horizonadvisory.org',
      '+880 1711 004520',
      'BDT',
      'HINV',
      'HREC',
      'Pay to Horizon Overseas Advisory Premier Bank account.',
      'Horizon Overseas Advisory — Authorized Financial Document.',
      JSON.stringify(['Cash', 'Bank Transfer', 'bKash', 'Nagad']),
      now
    );

    insertTpl.run(
      'ftpl-horizon-uk',
      horizonId,
      'Horizon Dhaka UK Standard Package',
      'United Kingdom',
      'Agency Service Charge',
      'Isolated Horizon agency service schedule.',
      now,
      now
    );
    insertTplItem.run(
      'ftpli-hor-1',
      'ftpl-horizon-uk',
      horizonId,
      'Dhaka File Opening & Advisory Charge',
      'Horizon standard counselling charge.',
      18000,
      'BDT',
      'Fixed',
      'Consultancy / Agency',
      'Collected by Agency',
      'Registration',
      'Immediate',
      1
    );
  });
}

function ensureAgencySettings(db: DatabaseSync, agencyId: string): AgencyFinancialSettings {
  let row = db
    .prepare('SELECT * FROM agency_financial_settings WHERE agency_id = ?')
    .get(agencyId) as Record<string, unknown> | undefined;

  if (!row) {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO agency_financial_settings (
        agency_id, agency_name, agency_logo_text, agency_address, contact_email, contact_phone,
        default_currency, invoice_prefix, receipt_prefix, payment_instructions, footer_thank_you_note,
        enabled_payment_methods_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      agencyId,
      'Consultancy Agency',
      'CW',
      'Consultancy Office Address',
      'billing@consultancy.edu',
      '+1 555 0100',
      'USD',
      'INV',
      'REC',
      'Pay via Bank Transfer or approved local method referencing your Invoice Number.',
      'Thank you for your payment.',
      JSON.stringify(['Cash', 'Bank Transfer', 'bKash', 'Nagad', 'Card', 'Other']),
      now
    );
    row = db
      .prepare('SELECT * FROM agency_financial_settings WHERE agency_id = ?')
      .get(agencyId) as Record<string, unknown>;
  }

  let parsedAccountDetails: PaymentAccountDetails | undefined;
  if (row.payment_account_details_json) {
    try {
      parsedAccountDetails = JSON.parse(
        String(row.payment_account_details_json)
      ) as PaymentAccountDetails;
    } catch {
      parsedAccountDetails = undefined;
    }
  }

  return {
    agencyId: String(row.agency_id),
    agencyName: String(row.agency_name),
    agencyLogoText: String(row.agency_logo_text),
    logoDataUrl: row.logo_data_url ? String(row.logo_data_url) : undefined,
    logoMimeType: row.logo_mime_type ? String(row.logo_mime_type) : undefined,
    brandColor: row.brand_color ? String(row.brand_color) : undefined,
    agencyAddress: String(row.agency_address),
    contactEmail: String(row.contact_email),
    contactPhone: String(row.contact_phone),
    defaultCurrency: String(row.default_currency) as SupportedCurrency,
    invoicePrefix: String(row.invoice_prefix),
    receiptPrefix: String(row.receipt_prefix),
    paymentInstructions: String(row.payment_instructions),
    paymentAccountDetails: parsedAccountDetails,
    footerThankYouNote: String(row.footer_thank_you_note),
    termsAndConditions: row.terms_and_conditions
      ? String(row.terms_and_conditions)
      : undefined,
    enabledPaymentMethods: JSON.parse(String(row.enabled_payment_methods_json)) as PaymentMethod[],
    updatedAt: String(row.updated_at),
  };
}

export function getFinanceState(agencyId: string): FinanceStatePayload {
  const db = getFinanceDb();
  const agencySettings = ensureAgencySettings(db, agencyId);

  const categories = (
    db
      .prepare('SELECT * FROM payment_categories WHERE agency_id = ? ORDER BY name ASC')
      .all(agencyId) as Record<string, unknown>[]
  ).map((r) => ({
    id: String(r.id),
    agencyId: String(r.agency_id),
    name: String(r.name),
    groupType: String(r.group_type) as PaymentTemplateCategory,
    active: Boolean(r.active),
  }));

  const tplRows = db
    .prepare('SELECT * FROM payment_templates WHERE agency_id = ? ORDER BY updated_at DESC')
    .all(agencyId) as Record<string, unknown>[];
  const tplItemRows = db
    .prepare(
      'SELECT * FROM payment_template_items WHERE agency_id = ? ORDER BY sort_order ASC, id ASC'
    )
    .all(agencyId) as Record<string, unknown>[];

  const itemsByTpl = new Map<string, PaymentTemplateItem[]>();
  for (const r of tplItemRows) {
    const tid = String(r.template_id);
    const list = itemsByTpl.get(tid) || [];
    list.push({
      id: String(r.id),
      templateId: tid,
      agencyId: String(r.agency_id),
      itemName: String(r.item_name),
      description: String(r.description),
      amount: Number(r.amount),
      currency: String(r.currency) as SupportedCurrency,
      paymentType: String(r.payment_type) as PaymentAmountType,
      paymentRecipient: String(r.payment_recipient) as PaymentRecipient,
      collectionMode: String(r.collection_mode) as CollectionMode,
      suggestedStage: String(r.suggested_stage),
      dueDateRule: String(r.due_date_rule),
      sortOrder: Number(r.sort_order),
    });
    itemsByTpl.set(tid, list);
  }

  const templates: PaymentTemplate[] = tplRows.map((r) => ({
    id: String(r.id),
    agencyId: String(r.agency_id),
    name: String(r.name),
    destinationCountry: String(r.destination_country),
    category: String(r.category) as PaymentTemplateCategory,
    description: String(r.description),
    active: Boolean(r.active),
    items: itemsByTpl.get(String(r.id)) || [],
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const plans: StudentPaymentPlan[] = (
    db
      .prepare('SELECT * FROM student_payment_plans WHERE agency_id = ? ORDER BY created_at DESC')
      .all(agencyId) as Record<string, unknown>[]
  ).map((r) => ({
    id: String(r.id),
    agencyId: String(r.agency_id),
    studentId: String(r.student_id),
    applicationId: r.application_id ? String(r.application_id) : undefined,
    destinationCountry: String(r.destination_country),
    planTitle: String(r.plan_title),
    appliedTemplateSnapshots: JSON.parse(String(r.applied_template_snapshots_json)),
    notes: r.notes ? String(r.notes) : undefined,
    createdById: String(r.created_by_id),
    createdByName: String(r.created_by_name),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const items: StudentPaymentItem[] = (
    db
      .prepare('SELECT * FROM student_payment_items WHERE agency_id = ? ORDER BY due_date ASC')
      .all(agencyId) as Record<string, unknown>[]
  ).map((r) => ({
    id: String(r.id),
    agencyId: String(r.agency_id),
    planId: String(r.plan_id),
    studentId: String(r.student_id),
    applicationId: r.application_id ? String(r.application_id) : undefined,
    destinationCountry: String(r.destination_country),
    sourceTemplateId: r.source_template_id ? String(r.source_template_id) : undefined,
    sourceTemplateName: r.source_template_name ? String(r.source_template_name) : undefined,
    category: String(r.category) as PaymentTemplateCategory,
    itemName: String(r.item_name),
    description: String(r.description),
    expectedAmount: Number(r.expected_amount),
    currency: String(r.currency) as SupportedCurrency,
    paymentType: String(r.payment_type) as PaymentAmountType,
    paymentRecipient: String(r.payment_recipient) as PaymentRecipient,
    collectionMode: String(r.collection_mode) as CollectionMode,
    paymentStage: String(r.payment_stage),
    dueDate: String(r.due_date),
    cancelled: Boolean(r.cancelled),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const transactions: PaymentTransaction[] = (
    db
      .prepare('SELECT * FROM payment_transactions WHERE agency_id = ? ORDER BY created_at DESC')
      .all(agencyId) as Record<string, unknown>[]
  ).map((r) => ({
    id: String(r.id),
    agencyId: String(r.agency_id),
    paymentItemId: String(r.payment_item_id),
    planId: String(r.plan_id),
    studentId: String(r.student_id),
    invoiceId: r.invoice_id ? String(r.invoice_id) : undefined,
    amount: Number(r.amount),
    currency: String(r.currency) as SupportedCurrency,
    originalAmount: r.original_amount != null ? Number(r.original_amount) : undefined,
    originalCurrency: r.original_currency
      ? (String(r.original_currency) as SupportedCurrency)
      : undefined,
    exchangeRate: r.exchange_rate != null ? Number(r.exchange_rate) : undefined,
    conversionDate: r.conversion_date ? String(r.conversion_date) : undefined,
    paymentDate: String(r.payment_date),
    paymentMethod: String(r.payment_method) as PaymentMethod,
    paymentRecipient: String(r.payment_recipient) as PaymentRecipient,
    collectionMode: String(r.collection_mode) as CollectionMode,
    referenceNumber: String(r.reference_number),
    receivedById: String(r.received_by_id),
    receivedByName: String(r.received_by_name),
    proofAttachmentName: r.proof_attachment_name ? String(r.proof_attachment_name) : undefined,
    notes: r.notes ? String(r.notes) : undefined,
    idempotencyKey: r.idempotency_key ? String(r.idempotency_key) : undefined,
    createdAt: String(r.created_at),
  }));

  const adjustments: PaymentAdjustment[] = (
    db
      .prepare('SELECT * FROM payment_adjustments WHERE agency_id = ? ORDER BY created_at DESC')
      .all(agencyId) as Record<string, unknown>[]
  ).map((r) => ({
    id: String(r.id),
    agencyId: String(r.agency_id),
    paymentItemId: String(r.payment_item_id),
    studentId: String(r.student_id),
    transactionId: r.transaction_id ? String(r.transaction_id) : undefined,
    adjustmentType: String(r.adjustment_type) as AdjustmentType,
    amount: Number(r.amount),
    currency: String(r.currency) as SupportedCurrency,
    reason: String(r.reason),
    approvedById: String(r.approved_by_id),
    approvedByName: String(r.approved_by_name),
    createdAt: String(r.created_at),
  }));

  const invoices: Invoice[] = (
    db
      .prepare('SELECT * FROM invoices WHERE agency_id = ? ORDER BY created_at DESC')
      .all(agencyId) as Record<string, unknown>[]
  ).map((r) => {
    let parsedItems: InvoiceLineItem[] | undefined;
    if (r.items_json) {
      try {
        const arr = JSON.parse(String(r.items_json));
        if (Array.isArray(arr) && arr.length > 0) {
          parsedItems = arr as InvoiceLineItem[];
        }
      } catch {
        parsedItems = undefined;
      }
    }
    let parsedItemIds: string[] | undefined;
    if (r.payment_item_ids_json) {
      try {
        const ids = JSON.parse(String(r.payment_item_ids_json));
        if (Array.isArray(ids) && ids.length > 0) {
          parsedItemIds = ids.map(String);
        }
      } catch {
        parsedItemIds = undefined;
      }
    }
    return {
      id: String(r.id),
      agencyId: String(r.agency_id),
      invoiceNumber: String(r.invoice_number),
      studentId: String(r.student_id),
      studentName: String(r.student_name),
      destinationCountry: String(r.destination_country),
      planId: r.plan_id ? String(r.plan_id) : undefined,
      paymentItemId: r.payment_item_id ? String(r.payment_item_id) : undefined,
      paymentItemIds: parsedItemIds,
      paymentDescription: String(r.payment_description),
      items: parsedItems,
      totalAmount: Number(r.total_amount),
      currency: String(r.currency) as SupportedCurrency,
      issueDate: String(r.issue_date),
      dueDate: String(r.due_date),
      paymentInstructions: String(r.payment_instructions),
      voided: Boolean(r.voided),
      createdById: String(r.created_by_id),
      createdByName: String(r.created_by_name),
      createdAt: String(r.created_at),
    };
  });

  const receipts: Receipt[] = (
    db
      .prepare('SELECT * FROM receipts WHERE agency_id = ? ORDER BY created_at DESC')
      .all(agencyId) as Record<string, unknown>[]
  ).map((r) => ({
    id: String(r.id),
    agencyId: String(r.agency_id),
    receiptNumber: String(r.receipt_number),
    documentKind: String(r.document_kind) as Receipt['documentKind'],
    transactionId: String(r.transaction_id),
    invoiceId: r.invoice_id ? String(r.invoice_id) : undefined,
    paymentItemId: String(r.payment_item_id),
    studentId: String(r.student_id),
    studentName: String(r.student_name),
    destinationCountry: String(r.destination_country),
    paymentDescription: String(r.payment_description),
    amountReceived: Number(r.amount_received),
    currency: String(r.currency) as SupportedCurrency,
    paymentDate: String(r.payment_date),
    paymentMethod: String(r.payment_method) as PaymentMethod,
    transactionReference: String(r.transaction_reference),
    paymentRecipient: String(r.payment_recipient) as PaymentRecipient,
    collectionMode: String(r.collection_mode) as CollectionMode,
    receivedByName: String(r.received_by_name),
    remainingBalanceAtIssue: Number(r.remaining_balance_at_issue),
    createdAt: String(r.created_at),
  }));

  const reminders: PaymentReminder[] = (
    db
      .prepare('SELECT * FROM payment_reminders WHERE agency_id = ? ORDER BY created_at DESC')
      .all(agencyId) as Record<string, unknown>[]
  ).map((r) => ({
    id: String(r.id),
    agencyId: String(r.agency_id),
    paymentItemId: String(r.payment_item_id),
    studentId: String(r.student_id),
    channel: String(r.channel) as PaymentReminder['channel'],
    note: String(r.note),
    linkedTaskId: r.linked_task_id ? String(r.linked_task_id) : undefined,
    sentByName: String(r.sent_by_name),
    createdAt: String(r.created_at),
  }));

  const commissions: UniversityCommissionRecord[] = (
    db
      .prepare('SELECT * FROM university_commissions WHERE agency_id = ? ORDER BY expected_date ASC')
      .all(agencyId) as Record<string, unknown>[]
  ).map((r) => ({
    id: String(r.id),
    agencyId: String(r.agency_id),
    applicationId: r.application_id ? String(r.application_id) : undefined,
    studentId: String(r.student_id),
    studentName: String(r.student_name),
    university: String(r.university),
    country: String(r.country),
    intake: String(r.intake),
    currency: String(r.currency) as SupportedCurrency,
    tuitionFeeAmount: Number(r.tuition_fee_amount),
    commissionRatePct: Number(r.commission_rate_pct),
    expectedCommissionAmount: Number(r.expected_commission_amount),
    receivedAmount: Number(r.received_amount),
    status: String(r.status) as CommissionStatus,
    expectedDate: String(r.expected_date),
    receivedDate: r.received_date ? String(r.received_date) : undefined,
    partnerName: r.partner_name ? String(r.partner_name) : undefined,
    partnerPayoutAmount: Number(r.partner_payout_amount),
    partnerPayoutStatus: String(r.partner_payout_status) as PartnerPayoutStatus,
    notes: r.notes ? String(r.notes) : undefined,
    updatedAt: String(r.updated_at),
  }));

  const auditLogs: FinancialAuditLog[] = (
    db
      .prepare(
        'SELECT * FROM financial_audit_logs WHERE agency_id = ? ORDER BY created_at DESC LIMIT 200'
      )
      .all(agencyId) as Record<string, unknown>[]
  ).map((r) => ({
    id: String(r.id),
    agencyId: String(r.agency_id),
    actorId: String(r.actor_id),
    actorName: String(r.actor_name),
    entityType: String(r.entity_type) as FinancialAuditLog['entityType'],
    entityId: String(r.entity_id),
    studentId: r.student_id ? String(r.student_id) : undefined,
    action: String(r.action),
    details: String(r.details),
    createdAt: String(r.created_at),
  }));

  return {
    agencySettings,
    categories,
    templates,
    plans,
    items,
    transactions,
    adjustments,
    invoices,
    receipts,
    reminders,
    commissions,
    auditLogs,
  };
}

export function savePaymentTemplate(
  agencyId: string,
  actor: FinanceActor,
  payload: {
    id?: string;
    name: string;
    destinationCountry: string;
    category: PaymentTemplateCategory;
    description: string;
    active: boolean;
    items: Omit<PaymentTemplateItem, 'id' | 'templateId' | 'agencyId'>[];
  }
): PaymentTemplate {
  const db = getFinanceDb();
  const now = new Date().toISOString();

  return runTransaction(db, () => {
    const existing = payload.id
      ? (db
          .prepare('SELECT * FROM payment_templates WHERE id = ? AND agency_id = ?')
          .get(payload.id, agencyId) as Record<string, unknown> | undefined)
      : undefined;

    const templateId = existing ? String(existing.id) : makeId('ftpl');

    if (existing) {
      db.prepare(
        `UPDATE payment_templates
         SET name = ?, destination_country = ?, category = ?, description = ?, active = ?, updated_at = ?
         WHERE id = ? AND agency_id = ?`
      ).run(
        payload.name.trim(),
        payload.destinationCountry.trim(),
        payload.category,
        payload.description.trim(),
        payload.active ? 1 : 0,
        now,
        templateId,
        agencyId
      );
      db.prepare(
        'DELETE FROM payment_template_items WHERE template_id = ? AND agency_id = ?'
      ).run(templateId, agencyId);
    } else {
      db.prepare(
        `INSERT INTO payment_templates (
          id, agency_id, name, destination_country, category, description, active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        templateId,
        agencyId,
        payload.name.trim(),
        payload.destinationCountry.trim(),
        payload.category,
        payload.description.trim(),
        payload.active ? 1 : 0,
        now,
        now
      );
    }

    const insertItem = db.prepare(
      `INSERT INTO payment_template_items (
        id, template_id, agency_id, item_name, description, amount, currency,
        payment_type, payment_recipient, collection_mode, suggested_stage, due_date_rule, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const savedItems: PaymentTemplateItem[] = payload.items.map((it, idx) => {
      const itemId = makeId('ftpli');
      const amt = Math.max(0, roundMoney(Number(it.amount) || 0));
      insertItem.run(
        itemId,
        templateId,
        agencyId,
        it.itemName.trim(),
        (it.description || '').trim(),
        amt,
        it.currency,
        it.paymentType,
        it.paymentRecipient,
        it.collectionMode,
        it.suggestedStage.trim() || 'Application Stage',
        it.dueDateRule.trim() || '+14 days',
        idx + 1
      );
      return {
        id: itemId,
        templateId,
        agencyId,
        itemName: it.itemName.trim(),
        description: (it.description || '').trim(),
        amount: amt,
        currency: it.currency,
        paymentType: it.paymentType,
        paymentRecipient: it.paymentRecipient,
        collectionMode: it.collectionMode,
        suggestedStage: it.suggestedStage.trim() || 'Application Stage',
        dueDateRule: it.dueDateRule.trim() || '+14 days',
        sortOrder: idx + 1,
      };
    });

    appendAudit(db, {
      agencyId,
      actor,
      entityType: 'template',
      entityId: templateId,
      action: existing ? 'Payment Template Updated' : 'Payment Template Created',
      details: `${existing ? 'Updated' : 'Created'} template "${payload.name}" (${payload.destinationCountry}, ${payload.category}). Existing student snapshots remain unaffected.`,
    });

    return {
      id: templateId,
      agencyId,
      name: payload.name.trim(),
      destinationCountry: payload.destinationCountry.trim(),
      category: payload.category,
      description: payload.description.trim(),
      active: payload.active,
      items: savedItems,
      createdAt: existing ? String(existing.created_at) : now,
      updatedAt: now,
    };
  });
}

export function duplicatePaymentTemplate(
  agencyId: string,
  actor: FinanceActor,
  templateId: string
): PaymentTemplate {
  const db = getFinanceDb();
  const state = getFinanceState(agencyId);
  const source = state.templates.find((t) => t.id === templateId);
  if (!source) {
    throw new Error('Source payment template not found.');
  }
  return savePaymentTemplate(agencyId, actor, {
    name: `${source.name} (Copy)`,
    destinationCountry: source.destinationCountry,
    category: source.category,
    description: source.description,
    active: source.active,
    items: source.items.map((i) => ({
      itemName: i.itemName,
      description: i.description,
      amount: i.amount,
      currency: i.currency,
      paymentType: i.paymentType,
      paymentRecipient: i.paymentRecipient,
      collectionMode: i.collectionMode,
      suggestedStage: i.suggestedStage,
      dueDateRule: i.dueDateRule,
      sortOrder: i.sortOrder,
    })),
  });
}

export function toggleTemplateActive(
  agencyId: string,
  actor: FinanceActor,
  templateId: string,
  active: boolean
) {
  const db = getFinanceDb();
  return runTransaction(db, () => {
    const existing = db
      .prepare('SELECT id, name FROM payment_templates WHERE id = ? AND agency_id = ?')
      .get(templateId, agencyId) as { id: string; name: string } | undefined;
    if (!existing) throw new Error('Template not found.');

    db.prepare(
      'UPDATE payment_templates SET active = ?, updated_at = ? WHERE id = ? AND agency_id = ?'
    ).run(active ? 1 : 0, new Date().toISOString(), templateId, agencyId);

    appendAudit(db, {
      agencyId,
      actor,
      entityType: 'template',
      entityId: templateId,
      action: active ? 'Template Activated' : 'Template Deactivated',
      details: `${active ? 'Activated' : 'Deactivated'} template "${existing.name}".`,
    });
  });
}

export function createStudentPaymentPlan(
  agencyId: string,
  actor: FinanceActor,
  payload: {
    studentId: string;
    studentName: string;
    applicationId?: string;
    destinationCountry: string;
    planTitle: string;
    appliedTemplateSnapshots: {
      templateId: string;
      templateName: string;
      category: PaymentTemplateCategory;
      capturedAt: string;
    }[];
    notes?: string;
    autoGenerateInvoices?: boolean;
    items: {
      sourceTemplateId?: string;
      sourceTemplateName?: string;
      category: PaymentTemplateCategory;
      itemName: string;
      description: string;
      expectedAmount: number;
      currency: SupportedCurrency;
      paymentType: PaymentAmountType;
      paymentRecipient: PaymentRecipient;
      collectionMode: CollectionMode;
      paymentStage: string;
      dueDate: string;
    }[];
  }
) {
  const db = getFinanceDb();
  const now = new Date().toISOString();
  const settings = ensureAgencySettings(db, agencyId);

  if (!payload.items || payload.items.length === 0) {
    throw new Error('At least one payment item is required to create a payment plan.');
  }

  return runTransaction(db, () => {
    const planId = makeId('plan');
    db.prepare(
      `INSERT INTO student_payment_plans (
        id, agency_id, student_id, application_id, destination_country, plan_title,
        applied_template_snapshots_json, notes, created_by_id, created_by_name, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      planId,
      agencyId,
      payload.studentId,
      payload.applicationId ?? null,
      payload.destinationCountry,
      payload.planTitle.trim(),
      JSON.stringify(payload.appliedTemplateSnapshots || []),
      payload.notes?.trim() ?? null,
      actor.userId,
      actor.userName,
      now,
      now
    );

    const insertItem = db.prepare(
      `INSERT INTO student_payment_items (
        id, agency_id, plan_id, student_id, application_id, destination_country,
        source_template_id, source_template_name, category, item_name, description,
        expected_amount, currency, payment_type, payment_recipient, collection_mode,
        payment_stage, due_date, cancelled, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    );

    const createdItemIds: string[] = [];

    for (const it of payload.items) {
      const itemId = makeId('pitem');
      const amt = Math.max(0, roundMoney(Number(it.expectedAmount) || 0));
      if (amt <= 0) {
        throw new Error(`Expected amount for "${it.itemName}" must be greater than zero.`);
      }
      insertItem.run(
        itemId,
        agencyId,
        planId,
        payload.studentId,
        payload.applicationId ?? null,
        payload.destinationCountry,
        it.sourceTemplateId ?? null,
        it.sourceTemplateName ?? null,
        it.category,
        it.itemName.trim(),
        (it.description || '').trim(),
        amt,
        it.currency,
        it.paymentType,
        it.paymentRecipient,
        it.collectionMode,
        it.paymentStage.trim() || 'Application Stage',
        it.dueDate,
        now,
        now
      );
      createdItemIds.push(itemId);

      if (payload.autoGenerateInvoices && it.collectionMode === 'Collected by Agency') {
        const invNum = nextDocumentNumber(db, agencyId, 'invoice', settings.invoicePrefix || 'INV');
        db.prepare(
          `INSERT INTO invoices (
            id, agency_id, invoice_number, student_id, student_name, destination_country,
            plan_id, payment_item_id, payment_description, total_amount, currency,
            issue_date, due_date, payment_instructions, voided, created_by_id, created_by_name, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
        ).run(
          makeId('inv'),
          agencyId,
          invNum,
          payload.studentId,
          payload.studentName,
          payload.destinationCountry,
          planId,
          itemId,
          it.itemName.trim(),
          amt,
          it.currency,
          getTodayDateISO(),
          it.dueDate,
          settings.paymentInstructions,
          actor.userId,
          actor.userName,
          now
        );
      }
    }

    appendAudit(db, {
      agencyId,
      actor,
      entityType: 'plan',
      entityId: planId,
      studentId: payload.studentId,
      action: 'Student Payment Plan Created',
      details: `Created plan "${payload.planTitle}" with ${createdItemIds.length} immutable snapshot item(s) for ${payload.studentName}.`,
    });

    return { planId, createdItemIds };
  });
}

export function addCustomPaymentItem(
  agencyId: string,
  actor: FinanceActor,
  payload: {
    planId?: string;
    studentId: string;
    studentName: string;
    destinationCountry: string;
    category: PaymentTemplateCategory;
    itemName: string;
    description: string;
    expectedAmount: number;
    currency: SupportedCurrency;
    paymentType: PaymentAmountType;
    paymentRecipient: PaymentRecipient;
    collectionMode: CollectionMode;
    paymentStage: string;
    dueDate: string;
  }
) {
  const db = getFinanceDb();
  const now = new Date().toISOString();
  const amt = roundMoney(Number(payload.expectedAmount) || 0);
  if (amt <= 0) throw new Error('Expected amount must be greater than zero.');

  return runTransaction(db, () => {
    let planId = payload.planId;
    if (!planId) {
      const existingPlan = db
        .prepare('SELECT id FROM student_payment_plans WHERE agency_id = ? AND student_id = ? LIMIT 1')
        .get(agencyId, payload.studentId) as { id: string } | undefined;
      if (existingPlan) {
        planId = existingPlan.id;
      } else {
        planId = makeId('plan');
        db.prepare(
          `INSERT INTO student_payment_plans (
            id, agency_id, student_id, application_id, destination_country, plan_title,
            applied_template_snapshots_json, notes, created_by_id, created_by_name, created_at, updated_at
          ) VALUES (?, ?, ?, NULL, ?, ?, '[]', 'Custom fee schedule', ?, ?, ?, ?)`
        ).run(
          planId,
          agencyId,
          payload.studentId,
          payload.destinationCountry,
          `${payload.destinationCountry} Payment Plan`,
          actor.userId,
          actor.userName,
          now,
          now
        );
      }
    }

    const itemId = makeId('pitem');
    db.prepare(
      `INSERT INTO student_payment_items (
        id, agency_id, plan_id, student_id, application_id, destination_country,
        source_template_id, source_template_name, category, item_name, description,
        expected_amount, currency, payment_type, payment_recipient, collection_mode,
        payment_stage, due_date, cancelled, created_at, updated_at
      ) VALUES (?, ?, ?, ?, NULL, ?, NULL, 'Custom Item', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    ).run(
      itemId,
      agencyId,
      planId,
      payload.studentId,
      payload.destinationCountry,
      payload.category,
      payload.itemName.trim(),
      payload.description.trim(),
      amt,
      payload.currency,
      payload.paymentType,
      payload.paymentRecipient,
      payload.collectionMode,
      payload.paymentStage.trim() || 'Custom Stage',
      payload.dueDate,
      now,
      now
    );

    appendAudit(db, {
      agencyId,
      actor,
      entityType: 'payment_item',
      entityId: itemId,
      studentId: payload.studentId,
      action: 'Custom Payment Item Added',
      details: `Added "${payload.itemName}" (${amt} ${payload.currency}) for ${payload.studentName}.`,
    });

    return { itemId, planId };
  });
}

export function setPaymentItemCancelled(
  agencyId: string,
  actor: FinanceActor,
  itemId: string,
  cancelled: boolean
) {
  const db = getFinanceDb();
  return runTransaction(db, () => {
    const item = db
      .prepare('SELECT id, student_id, item_name FROM student_payment_items WHERE id = ? AND agency_id = ?')
      .get(itemId, agencyId) as { id: string; student_id: string; item_name: string } | undefined;
    if (!item) throw new Error('Payment item not found.');

    db.prepare(
      'UPDATE student_payment_items SET cancelled = ?, updated_at = ? WHERE id = ? AND agency_id = ?'
    ).run(cancelled ? 1 : 0, new Date().toISOString(), itemId, agencyId);

    appendAudit(db, {
      agencyId,
      actor,
      entityType: 'payment_item',
      entityId: itemId,
      studentId: item.student_id,
      action: cancelled ? 'Payment Item Cancelled' : 'Payment Item Restored',
      details: `${cancelled ? 'Cancelled' : 'Restored'} "${item.item_name}".`,
    });
  });
}

export function recordPaymentTransaction(
  agencyId: string,
  actor: FinanceActor,
  payload: {
    paymentItemId: string;
    studentName: string;
    invoiceId?: string;
    amount: number;
    originalAmount?: number;
    originalCurrency?: SupportedCurrency;
    exchangeRate?: number;
    conversionDate?: string;
    paymentDate: string;
    paymentMethod: PaymentMethod;
    paymentRecipient: PaymentRecipient;
    collectionMode: CollectionMode;
    referenceNumber: string;
    proofAttachmentName?: string;
    notes?: string;
    idempotencyKey?: string;
  }
) {
  const db = getFinanceDb();
  const settings = ensureAgencySettings(db, agencyId);
  const amount = roundMoney(Number(payload.amount) || 0);

  if (amount <= 0) {
    throw new Error('Payment amount must be greater than zero.');
  }

  return runTransaction(db, () => {
    if (payload.idempotencyKey) {
      const dup = db
        .prepare(
          'SELECT id FROM payment_transactions WHERE agency_id = ? AND idempotency_key = ?'
        )
        .get(agencyId, payload.idempotencyKey) as { id: string } | undefined;
      if (dup) {
        const existingReceipt = db
          .prepare('SELECT * FROM receipts WHERE transaction_id = ? AND agency_id = ?')
          .get(dup.id, agencyId);
        return { duplicate: true, transactionId: dup.id, receipt: existingReceipt };
      }
    }

    const balance = computeItemFinancialBalance(db, agencyId, payload.paymentItemId);
    if (Boolean(balance.itemRow.cancelled)) {
      throw new Error('Cannot record payment against a cancelled payment item.');
    }
    if (amount > balance.remainingBalance + 0.001) {
      throw new Error(
        `Amount (${amount} ${String(balance.itemRow.currency)}) exceeds outstanding balance (${balance.remainingBalance} ${String(balance.itemRow.currency)}). Use an adjustment first if fee increased.`
      );
    }

    const now = new Date().toISOString();
    const txId = makeId('tx');
    const currency = String(balance.itemRow.currency) as SupportedCurrency;
    const planId = String(balance.itemRow.plan_id);
    const studentId = String(balance.itemRow.student_id);
    const remainingAfter = Math.max(0, roundMoney(balance.remainingBalance - amount));

    db.prepare(
      `INSERT INTO payment_transactions (
        id, agency_id, payment_item_id, plan_id, student_id, invoice_id, amount, currency,
        original_amount, original_currency, exchange_rate, conversion_date,
        payment_date, payment_method, payment_recipient, collection_mode, reference_number,
        received_by_id, received_by_name, proof_attachment_name, notes, idempotency_key, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      txId,
      agencyId,
      payload.paymentItemId,
      planId,
      studentId,
      payload.invoiceId ?? null,
      amount,
      currency,
      payload.originalAmount != null ? roundMoney(Number(payload.originalAmount)) : null,
      payload.originalCurrency ?? null,
      payload.exchangeRate != null ? Number(payload.exchangeRate) : null,
      payload.conversionDate ?? null,
      payload.paymentDate,
      payload.paymentMethod,
      payload.paymentRecipient,
      payload.collectionMode,
      payload.referenceNumber.trim() || '—',
      actor.userId,
      actor.userName,
      payload.proofAttachmentName ?? null,
      payload.notes?.trim() ?? null,
      payload.idempotencyKey ?? null,
      now
    );

    db.prepare('UPDATE student_payment_items SET updated_at = ? WHERE id = ? AND agency_id = ?').run(
      now,
      payload.paymentItemId,
      agencyId
    );

    // Generate official agency Receipt OR External Acknowledgement (when paid directly to provider)
    const isDirectExternal = payload.collectionMode === 'Paid Directly by Student to Provider';
    const docKind: Receipt['documentKind'] = isDirectExternal
      ? 'External Acknowledgement'
      : 'Receipt';
    const receiptNumber = isDirectExternal
      ? nextDocumentNumber(db, agencyId, 'ack', 'ACK')
      : nextDocumentNumber(db, agencyId, 'receipt', settings.receiptPrefix || 'REC');

    const receiptId = makeId('rec');
    const itemName = String(balance.itemRow.item_name);
    const destCountry = String(balance.itemRow.destination_country);

    db.prepare(
      `INSERT INTO receipts (
        id, agency_id, receipt_number, document_kind, transaction_id, invoice_id, payment_item_id,
        student_id, student_name, destination_country, payment_description, amount_received,
        currency, payment_date, payment_method, transaction_reference, payment_recipient,
        collection_mode, received_by_name, remaining_balance_at_issue, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      receiptId,
      agencyId,
      receiptNumber,
      docKind,
      txId,
      payload.invoiceId ?? null,
      payload.paymentItemId,
      studentId,
      payload.studentName,
      destCountry,
      itemName,
      amount,
      currency,
      payload.paymentDate,
      payload.paymentMethod,
      payload.referenceNumber.trim() || '—',
      payload.paymentRecipient,
      payload.collectionMode,
      actor.userName,
      remainingAfter,
      now
    );

    appendAudit(db, {
      agencyId,
      actor,
      entityType: 'transaction',
      entityId: txId,
      studentId,
      action: isDirectExternal ? 'External Payment Recorded' : 'Payment Collected & Receipt Issued',
      details: `Recorded ${amount} ${currency} for "${itemName}" (${payload.paymentMethod}, ${payload.collectionMode}). Generated ${receiptNumber}.`,
    });

    return {
      duplicate: false,
      transactionId: txId,
      receiptId,
      receiptNumber,
      documentKind: docKind,
      remainingBalanceAtIssue: remainingAfter,
    };
  });
}

export function recordPaymentAdjustment(
  agencyId: string,
  actor: FinanceActor,
  payload: {
    paymentItemId: string;
    studentName: string;
    adjustmentType: AdjustmentType;
    amount: number;
    reason: string;
  }
) {
  const db = getFinanceDb();
  const amount = roundMoney(Number(payload.amount) || 0);
  if (amount <= 0) throw new Error('Adjustment amount must be greater than zero.');
  if (!payload.reason.trim()) throw new Error('Adjustment reason is required for audit compliance.');

  return runTransaction(db, () => {
    const balance = computeItemFinancialBalance(db, agencyId, payload.paymentItemId);
    const currency = String(balance.itemRow.currency) as SupportedCurrency;
    const studentId = String(balance.itemRow.student_id);
    const itemName = String(balance.itemRow.item_name);

    if (payload.adjustmentType === 'Refund' && amount > balance.netCollected + 0.001) {
      throw new Error(
        `Refund (${amount} ${currency}) cannot exceed net collected amount (${balance.netCollected} ${currency}).`
      );
    }

    if (
      (payload.adjustmentType === 'Discount' || payload.adjustmentType === 'Waiver') &&
      amount > balance.remainingBalance + 0.001
    ) {
      throw new Error(
        `${payload.adjustmentType} (${amount} ${currency}) exceeds remaining unpaid balance (${balance.remainingBalance} ${currency}).`
      );
    }

    const adjId = makeId('adj');
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO payment_adjustments (
        id, agency_id, payment_item_id, student_id, transaction_id, adjustment_type,
        amount, currency, reason, approved_by_id, approved_by_name, created_at
      ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      adjId,
      agencyId,
      payload.paymentItemId,
      studentId,
      payload.adjustmentType,
      amount,
      currency,
      payload.reason.trim(),
      actor.userId,
      actor.userName,
      now
    );

    db.prepare('UPDATE student_payment_items SET updated_at = ? WHERE id = ? AND agency_id = ?').run(
      now,
      payload.paymentItemId,
      agencyId
    );

    appendAudit(db, {
      agencyId,
      actor,
      entityType: 'adjustment',
      entityId: adjId,
      studentId,
      action: `Payment ${payload.adjustmentType} Recorded`,
      details: `${payload.adjustmentType} of ${amount} ${currency} on "${itemName}" for ${payload.studentName}. Reason: ${payload.reason.trim()}`,
    });

    return { adjustmentId: adjId };
  });
}

export function generateInvoice(
  agencyId: string,
  actor: FinanceActor,
  payload: {
    studentId: string;
    studentName: string;
    destinationCountry: string;
    planId?: string;
    paymentItemId?: string;
    paymentItemIds?: string[];
    paymentDescription?: string;
    items?: InvoiceLineItem[];
    totalAmount?: number;
    currency: SupportedCurrency;
    dueDate: string;
    paymentInstructions?: string;
  }
) {
  const db = getFinanceDb();
  const settings = ensureAgencySettings(db, agencyId);

  const sanitizedItems: InvoiceLineItem[] | undefined =
    Array.isArray(payload.items) && payload.items.length > 0
      ? payload.items
          .map((it, idx) => {
            const qty =
              it.quantity != null && Number.isFinite(Number(it.quantity)) && Number(it.quantity) > 0
                ? Number(it.quantity)
                : undefined;
            const unit =
              it.unitPrice != null && Number.isFinite(Number(it.unitPrice)) && Number(it.unitPrice) >= 0
                ? roundMoney(Number(it.unitPrice))
                : undefined;
            const rawAmt = Number(it.amount);
            const computedAmt =
              Number.isFinite(rawAmt) && rawAmt > 0
                ? roundMoney(rawAmt)
                : qty != null && unit != null
                  ? roundMoney(qty * unit)
                  : 0;
            return {
              id: it.id || `line-${idx + 1}`,
              description: String(it.description || '').trim(),
              details: it.details ? String(it.details).trim() : undefined,
              quantity: qty,
              unitPrice: unit,
              amount: computedAmt,
              paymentItemId: it.paymentItemId ? String(it.paymentItemId) : undefined,
            };
          })
          .filter((it) => it.description.length > 0 && it.amount > 0)
      : undefined;

  const amt =
    sanitizedItems && sanitizedItems.length > 0
      ? roundMoney(sanitizedItems.reduce((s, it) => s + it.amount, 0))
      : roundMoney(Number(payload.totalAmount) || 0);
  if (amt <= 0) throw new Error('Invoice amount must be greater than zero.');

  const derivedDescription =
    (payload.paymentDescription || '').trim() ||
    (sanitizedItems && sanitizedItems.length === 1
      ? sanitizedItems[0].description
      : sanitizedItems && sanitizedItems.length > 1
        ? `${sanitizedItems[0].description} (+${sanitizedItems.length - 1} more item${sanitizedItems.length - 1 === 1 ? '' : 's'})`
        : 'Consultancy Fee Invoice');

  const derivedPaymentItemIds = Array.from(
    new Set(
      [
        ...(Array.isArray(payload.paymentItemIds) ? payload.paymentItemIds : []),
        ...(sanitizedItems?.map((it) => it.paymentItemId).filter(Boolean) as string[] || []),
        ...(payload.paymentItemId ? [payload.paymentItemId] : []),
      ].filter(Boolean)
    )
  );
  const singleItemId =
    payload.paymentItemId ??
    (derivedPaymentItemIds.length === 1 ? derivedPaymentItemIds[0] : undefined);

  return runTransaction(db, () => {
    const invoiceNumber = nextDocumentNumber(
      db,
      agencyId,
      'invoice',
      settings.invoicePrefix || 'INV'
    );
    const invoiceId = makeId('inv');
    const now = new Date().toISOString();
    const issueDate = getTodayDateISO();

    db.prepare(
      `INSERT INTO invoices (
        id, agency_id, invoice_number, student_id, student_name, destination_country,
        plan_id, payment_item_id, payment_item_ids_json, payment_description, items_json,
        total_amount, currency, issue_date, due_date, payment_instructions, voided,
        created_by_id, created_by_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
    ).run(
      invoiceId,
      agencyId,
      invoiceNumber,
      payload.studentId,
      payload.studentName,
      payload.destinationCountry,
      payload.planId ?? null,
      singleItemId ?? null,
      derivedPaymentItemIds.length > 0 ? JSON.stringify(derivedPaymentItemIds) : null,
      derivedDescription,
      sanitizedItems && sanitizedItems.length > 0 ? JSON.stringify(sanitizedItems) : null,
      amt,
      payload.currency,
      issueDate,
      payload.dueDate,
      (payload.paymentInstructions || settings.paymentInstructions).trim(),
      actor.userId,
      actor.userName,
      now
    );

    appendAudit(db, {
      agencyId,
      actor,
      entityType: 'invoice',
      entityId: invoiceId,
      studentId: payload.studentId,
      action: 'Invoice Generated',
      details: `Issued immutable invoice ${invoiceNumber} (${amt} ${payload.currency}${sanitizedItems && sanitizedItems.length > 1 ? `, ${sanitizedItems.length} line items` : ''}) to ${payload.studentName}.`,
    });

    return { invoiceId, invoiceNumber };
  });
}

export function createPaymentReminder(
  agencyId: string,
  actor: FinanceActor,
  payload: {
    paymentItemId: string;
    studentId: string;
    channel: PaymentReminder['channel'];
    note: string;
    linkedTaskId?: string;
  }
) {
  const db = getFinanceDb();
  return runTransaction(db, () => {
    const remId = makeId('rem');
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO payment_reminders (
        id, agency_id, payment_item_id, student_id, channel, note, linked_task_id, sent_by_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      remId,
      agencyId,
      payload.paymentItemId,
      payload.studentId,
      payload.channel,
      payload.note.trim(),
      payload.linkedTaskId ?? null,
      actor.userName,
      now
    );

    appendAudit(db, {
      agencyId,
      actor,
      entityType: 'reminder',
      entityId: remId,
      studentId: payload.studentId,
      action: 'Payment Reminder Logged',
      details: `${payload.channel}: ${payload.note.trim()}`,
    });

    return { reminderId: remId };
  });
}

export function saveCommissionRecord(
  agencyId: string,
  actor: FinanceActor,
  payload: Omit<UniversityCommissionRecord, 'agencyId' | 'updatedAt' | 'id'> & { id?: string }
) {
  const db = getFinanceDb();
  const now = new Date().toISOString();
  const tuitionFee = Math.max(0, roundMoney(Number(payload.tuitionFeeAmount) || 0));
  const rate = Math.max(0, Number(payload.commissionRatePct) || 0);
  const expectedComm =
    payload.expectedCommissionAmount > 0
      ? roundMoney(payload.expectedCommissionAmount)
      : roundMoney((tuitionFee * rate) / 100);
  const receivedAmt = Math.max(0, roundMoney(Number(payload.receivedAmount) || 0));
  const payoutAmt = Math.max(0, roundMoney(Number(payload.partnerPayoutAmount) || 0));

  return runTransaction(db, () => {
    const existing = payload.id
      ? (db
          .prepare('SELECT id FROM university_commissions WHERE id = ? AND agency_id = ?')
          .get(payload.id, agencyId) as { id: string } | undefined)
      : undefined;

    const commId = existing ? existing.id : makeId('comm');

    if (existing) {
      db.prepare(
        `UPDATE university_commissions
         SET application_id = ?, student_id = ?, student_name = ?, university = ?, country = ?,
             intake = ?, currency = ?, tuition_fee_amount = ?, commission_rate_pct = ?,
             expected_commission_amount = ?, received_amount = ?, status = ?, expected_date = ?,
             received_date = ?, partner_name = ?, partner_payout_amount = ?, partner_payout_status = ?,
             notes = ?, updated_at = ?
         WHERE id = ? AND agency_id = ?`
      ).run(
        payload.applicationId ?? null,
        payload.studentId,
        payload.studentName,
        payload.university,
        payload.country,
        payload.intake,
        payload.currency,
        tuitionFee,
        rate,
        expectedComm,
        receivedAmt,
        payload.status,
        payload.expectedDate,
        payload.receivedDate ?? null,
        payload.partnerName?.trim() ?? null,
        payoutAmt,
        payload.partnerPayoutStatus,
        payload.notes?.trim() ?? null,
        now,
        commId,
        agencyId
      );
    } else {
      db.prepare(
        `INSERT INTO university_commissions (
          id, agency_id, application_id, student_id, student_name, university, country, intake,
          currency, tuition_fee_amount, commission_rate_pct, expected_commission_amount, received_amount,
          status, expected_date, received_date, partner_name, partner_payout_amount, partner_payout_status,
          notes, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        commId,
        agencyId,
        payload.applicationId ?? null,
        payload.studentId,
        payload.studentName,
        payload.university,
        payload.country,
        payload.intake,
        payload.currency,
        tuitionFee,
        rate,
        expectedComm,
        receivedAmt,
        payload.status,
        payload.expectedDate,
        payload.receivedDate ?? null,
        payload.partnerName?.trim() ?? null,
        payoutAmt,
        payload.partnerPayoutStatus,
        payload.notes?.trim() ?? null,
        now
      );
    }

    appendAudit(db, {
      agencyId,
      actor,
      entityType: 'commission',
      entityId: commId,
      studentId: payload.studentId,
      action: existing ? 'University Commission Updated' : 'University Commission Added',
      details: `${payload.university} (${payload.studentName}): ${expectedComm} ${payload.currency} (${payload.status}).`,
    });

    return { commissionId: commId };
  });
}

export function updateAgencyFinancialSettings(
  agencyId: string,
  actor: FinanceActor,
  patch: Partial<AgencyFinancialSettings>
): AgencyFinancialSettings {
  const db = getFinanceDb();
  const current = ensureAgencySettings(db, agencyId);
  const now = new Date().toISOString();

  let nextBrandColor = current.brandColor;
  if (patch.brandColor !== undefined) {
    const trimmedColor = (patch.brandColor || '').trim();
    if (!trimmedColor) {
      nextBrandColor = undefined;
    } else if (/^#[0-9a-fA-F]{6}$/.test(trimmedColor)) {
      nextBrandColor = trimmedColor.toUpperCase();
    } else {
      throw new Error('Brand color must be a valid 6-digit hex color (e.g. #1D4ED8).');
    }
  }

  let nextAccountDetails = current.paymentAccountDetails;
  if (patch.paymentAccountDetails !== undefined) {
    const raw = patch.paymentAccountDetails || {};
    nextAccountDetails = {
      bankTransfer: raw.bankTransfer?.trim() || undefined,
      bkash: raw.bkash?.trim() || undefined,
      nagad: raw.nagad?.trim() || undefined,
      card: raw.card?.trim() || undefined,
      cash: raw.cash?.trim() || undefined,
      other: raw.other?.trim() || undefined,
    };
  }

  const nextTerms =
    patch.termsAndConditions !== undefined
      ? patch.termsAndConditions.trim() || undefined
      : current.termsAndConditions;

  const updated: AgencyFinancialSettings = {
    ...current,
    ...patch,
    brandColor: nextBrandColor,
    paymentAccountDetails: nextAccountDetails,
    termsAndConditions: nextTerms,
    agencyId,
    updatedAt: now,
  };

  runTransaction(db, () => {
    db.prepare(
      `UPDATE agency_financial_settings
       SET agency_name = ?, agency_logo_text = ?, logo_data_url = ?, logo_mime_type = ?,
           brand_color = ?, agency_address = ?, contact_email = ?, contact_phone = ?,
           default_currency = ?, invoice_prefix = ?, receipt_prefix = ?, payment_instructions = ?,
           payment_account_details_json = ?, footer_thank_you_note = ?, terms_and_conditions = ?,
           enabled_payment_methods_json = ?, updated_at = ?
       WHERE agency_id = ?`
    ).run(
      updated.agencyName,
      updated.agencyLogoText,
      updated.logoDataUrl ?? null,
      updated.logoMimeType ?? null,
      updated.brandColor ?? null,
      updated.agencyAddress,
      updated.contactEmail,
      updated.contactPhone,
      updated.defaultCurrency,
      updated.invoicePrefix,
      updated.receiptPrefix,
      updated.paymentInstructions,
      updated.paymentAccountDetails ? JSON.stringify(updated.paymentAccountDetails) : null,
      updated.footerThankYouNote,
      updated.termsAndConditions ?? null,
      JSON.stringify(updated.enabledPaymentMethods),
      now,
      agencyId
    );

    // Keep agency_profiles in sync if initialized
    const hasProfileTable = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='agency_profiles'")
      .get();
    if (hasProfileTable) {
      const profileCols = db
        .prepare('PRAGMA table_info(agency_profiles)')
        .all() as { name: string }[];
      if (!profileCols.some((c) => c.name === 'brand_color')) {
        db.exec('ALTER TABLE agency_profiles ADD COLUMN brand_color TEXT;');
      }
      db.prepare(
        `UPDATE agency_profiles
         SET name = ?, brand_color = ?, updated_at = ?
         WHERE agency_id = ?`
      ).run(updated.agencyName, updated.brandColor ?? null, now, agencyId);
    }

    appendAudit(db, {
      agencyId,
      actor,
      entityType: 'settings',
      entityId: agencyId,
      action: 'Financial Settings Updated',
      details: `Updated agency financial branding, prefixes (${updated.invoicePrefix}/${updated.receiptPrefix}), and payment methods.`,
    });
  });

  return updated;
}

export function saveCategoryConfig(
  agencyId: string,
  actor: FinanceActor,
  payload: { id?: string; name: string; groupType: PaymentTemplateCategory; active: boolean }
) {
  const db = getFinanceDb();
  return runTransaction(db, () => {
    const id = payload.id || makeId('cat');
    const existing = payload.id
      ? (db
          .prepare('SELECT id FROM payment_categories WHERE id = ? AND agency_id = ?')
          .get(payload.id, agencyId) as { id: string } | undefined)
      : undefined;

    if (existing) {
      db.prepare(
        'UPDATE payment_categories SET name = ?, group_type = ?, active = ? WHERE id = ? AND agency_id = ?'
      ).run(payload.name.trim(), payload.groupType, payload.active ? 1 : 0, id, agencyId);
    } else {
      db.prepare(
        'INSERT INTO payment_categories (id, agency_id, name, group_type, active) VALUES (?, ?, ?, ?, ?)'
      ).run(id, agencyId, payload.name.trim(), payload.groupType, payload.active ? 1 : 0);
    }

    appendAudit(db, {
      agencyId,
      actor,
      entityType: 'settings',
      entityId: id,
      action: existing ? 'Payment Category Updated' : 'Payment Category Created',
      details: `${payload.name.trim()} (${payload.groupType})`,
    });
    return { id };
  });
}
