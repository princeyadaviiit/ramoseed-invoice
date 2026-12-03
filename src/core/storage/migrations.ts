import { DbAdapter } from './dbDriver';

export interface Migration {
  version: number;
  name: string;
  upSql: string;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    upSql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS business_profile (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        legal_name TEXT NOT NULL,
        trade_name TEXT NOT NULL,
        address_line1 TEXT NOT NULL,
        address_line2 TEXT NOT NULL,
        city TEXT NOT NULL,
        district TEXT NOT NULL,
        state TEXT NOT NULL,
        state_code TEXT NOT NULL,
        pin_code TEXT NOT NULL,
        phone TEXT NOT NULL,
        email TEXT NOT NULL,
        is_gst_registered INTEGER NOT NULL DEFAULT 0,
        gst_confirmed_by_owner INTEGER NOT NULL DEFAULT 0,
        gstin TEXT NOT NULL,
        logo_uri TEXT,
        bank_account_holder TEXT NOT NULL,
        bank_name TEXT NOT NULL,
        account_number TEXT NOT NULL,
        ifsc TEXT NOT NULL,
        branch TEXT NOT NULL,
        declaration TEXT NOT NULL,
        invoice_footer TEXT NOT NULL,
        non_gst_footer_note TEXT NOT NULL,
        signature_label TEXT NOT NULL,
        profile_confirmed_by_owner INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS parties (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        billing_address TEXT NOT NULL,
        shipping_address TEXT NOT NULL,
        state TEXT NOT NULL,
        state_code TEXT NOT NULL,
        gstin TEXT NOT NULL,
        phone TEXT NOT NULL,
        email TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_parties_name ON parties(name);

      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        hsn_sac TEXT NOT NULL,
        unit TEXT NOT NULL,
        default_rate_paise INTEGER NOT NULL,
        default_gst_rate REAL NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_products_name ON products(name);

      CREATE TABLE IF NOT EXISTS invoice_sequences (
        financial_year TEXT NOT NULL,
        series TEXT NOT NULL,
        last_sequence INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (financial_year, series)
      );

      CREATE TABLE IF NOT EXISTS invoices (
        id TEXT PRIMARY KEY,
        invoice_number TEXT UNIQUE,
        series TEXT NOT NULL,
        financial_year TEXT NOT NULL,
        sequence_number INTEGER,
        mode TEXT NOT NULL,
        status TEXT NOT NULL,
        issue_date TEXT NOT NULL,
        due_date TEXT NOT NULL,
        supplier_snapshot_json TEXT NOT NULL,
        buyer_id TEXT,
        buyer_snapshot_json TEXT NOT NULL,
        place_of_supply_state TEXT NOT NULL,
        place_of_supply_code TEXT NOT NULL,
        reverse_charge INTEGER NOT NULL DEFAULT 0,
        delivery_note TEXT NOT NULL,
        payment_terms TEXT NOT NULL,
        buyer_order_no TEXT NOT NULL,
        dispatch_doc_no TEXT NOT NULL,
        dispatched_through TEXT NOT NULL,
        destination TEXT NOT NULL,
        invoice_discount_type TEXT NOT NULL DEFAULT 'FIXED',
        invoice_discount_value REAL NOT NULL DEFAULT 0,
        round_off_enabled INTEGER NOT NULL DEFAULT 1,
        gross_subtotal_paise INTEGER NOT NULL,
        discount_paise INTEGER NOT NULL,
        taxable_value_paise INTEGER NOT NULL,
        cgst_paise INTEGER NOT NULL,
        sgst_paise INTEGER NOT NULL,
        igst_paise INTEGER NOT NULL,
        cess_paise INTEGER NOT NULL DEFAULT 0,
        round_off_paise INTEGER NOT NULL,
        grand_total_paise INTEGER NOT NULL,
        amount_in_words TEXT NOT NULL,
        notes TEXT NOT NULL,
        pdf_uri TEXT,
        pdf_generated_at TEXT,
        pdf_generation_error TEXT,
        cancelled_at TEXT,
        cancellation_reason TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        issued_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_invoices_status_date ON invoices(status, issue_date DESC);
      CREATE INDEX IF NOT EXISTS idx_invoices_fy_series ON invoices(financial_year, series);

      CREATE TABLE IF NOT EXISTS invoice_lines (
        id TEXT PRIMARY KEY,
        invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
        sort_order INTEGER NOT NULL,
        product_id TEXT,
        description TEXT NOT NULL,
        hsn_sac TEXT NOT NULL,
        quantity REAL NOT NULL,
        unit TEXT NOT NULL,
        rate_paise INTEGER NOT NULL,
        discount_type TEXT NOT NULL,
        discount_value REAL NOT NULL,
        discount_paise INTEGER NOT NULL,
        taxable_value_paise INTEGER NOT NULL,
        gst_rate REAL NOT NULL,
        cgst_paise INTEGER NOT NULL,
        sgst_paise INTEGER NOT NULL,
        igst_paise INTEGER NOT NULL,
        line_total_paise INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_invoice_lines_invoice_id ON invoice_lines(invoice_id, sort_order);

      CREATE TABLE IF NOT EXISTS telegram_deliveries (
        id TEXT PRIMARY KEY,
        invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
        chat_id TEXT NOT NULL,
        state TEXT NOT NULL,
        attempt_count INTEGER NOT NULL DEFAULT 0,
        last_attempt_at TEXT,
        response_summary TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_telegram_deliveries_invoice ON telegram_deliveries(invoice_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `,
  },
  {
    version: 2,
    name: 'add_bag_size_and_weight_totals',
    upSql: `
      ALTER TABLE products ADD COLUMN default_bag_size_kg REAL NOT NULL DEFAULT 1;
      ALTER TABLE invoice_lines ADD COLUMN bag_size_kg REAL NOT NULL DEFAULT 1;
      ALTER TABLE invoice_lines ADD COLUMN total_weight_kg REAL NOT NULL DEFAULT 0;
      ALTER TABLE invoices ADD COLUMN total_bags REAL NOT NULL DEFAULT 0;
      ALTER TABLE invoices ADD COLUMN total_weight_kg REAL NOT NULL DEFAULT 0;

      UPDATE invoice_lines
      SET total_weight_kg = quantity * bag_size_kg
      WHERE total_weight_kg = 0;

      UPDATE invoices
      SET
        total_bags = COALESCE((SELECT SUM(quantity) FROM invoice_lines WHERE invoice_lines.invoice_id = invoices.id), 0),
        total_weight_kg = COALESCE((SELECT SUM(total_weight_kg) FROM invoice_lines WHERE invoice_lines.invoice_id = invoices.id), 0)
      WHERE total_bags = 0 AND total_weight_kg = 0;
    `,
  },
  {
    version: 3,
    name: 'add_reusable_cancelled_invoice_numbers',
    upSql: `
      ALTER TABLE invoices ADD COLUMN cancelled_invoice_number TEXT;

      CREATE TABLE IF NOT EXISTS reusable_invoice_numbers (
        financial_year TEXT NOT NULL,
        series TEXT NOT NULL,
        sequence_number INTEGER NOT NULL,
        invoice_number TEXT NOT NULL,
        cancelled_at TEXT NOT NULL,
        PRIMARY KEY (financial_year, series, sequence_number)
      );
    `,
  },
];

export async function runMigrations(db: DbAdapter): Promise<number> {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = await db.getAllAsync<{ version: number }>(
    'SELECT version FROM schema_migrations ORDER BY version ASC;'
  );
  const applied = new Set(appliedRows.map((r) => r.version));

  let latestVersion = appliedRows.length > 0 ? appliedRows[appliedRows.length - 1].version : 0;

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    await db.withTransactionAsync(async (tx) => {
      await tx.execAsync(migration.upSql);
      await tx.runAsync(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?);',
        [migration.version, migration.name, new Date().toISOString()]
      );
    });
    latestVersion = migration.version;
  }

  return latestVersion;
}
