// Speedy Bites — database layer (standalone deploy).
//
// Production: Neon Postgres via DATABASE_URL (drizzle-orm/node-postgres).
// Local testing: embedded PGlite (PG_LITE=1 ya DATABASE_URL=pglite:<dir>)
// — asal Postgres engine, wahi dialect, koi server install nahi chahiye.
//
// SQLite fallback jaan-boojh kar nahi rakha: production Postgres hai, aur
// do dialects ka matlab hota do schema + do actions copies — drift ka
// khatra. PGlite local testing ke liye kaafi hai.

import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import { sql } from "drizzle-orm";
import { Pool } from "pg";
import { PGlite } from "@electric-sql/pglite";
import * as schema from "./schema";

export type AppDb = NodePgDatabase<typeof schema> | PgliteDatabase<typeof schema>;

export type DbKind = "postgres" | "pglite";

export interface DbHandle {
  db: AppDb;
  kind: DbKind;
  close: () => Promise<void>;
}

// Postgres prepared statements allow only ONE command each, so the
// migration is a list of single statements, executed in order.
const MIGRATION_STATEMENTS: string[] = [
  `DO $$ BEGIN
    CREATE TYPE order_status AS ENUM ('new', 'accepted', 'preparing', 'on_the_way', 'delivered', 'cancelled');
  EXCEPTION WHEN duplicate_object THEN null;
  END $$`,
  `DO $$ BEGIN
    CREATE TYPE rider_status AS ENUM ('pending', 'approved', 'rejected');
  EXCEPTION WHEN duplicate_object THEN null;
  END $$`,
  `DO $$ BEGIN
    CREATE TYPE payment_method AS ENUM ('cod', 'online');
  EXCEPTION WHEN duplicate_object THEN null;
  END $$`,
  `DO $$ BEGIN
    CREATE TYPE settlement_method AS ENUM ('jazzcash', 'easypaisa', 'sadapay');
  EXCEPTION WHEN duplicate_object THEN null;
  END $$`,
  `DO $$ BEGIN
    CREATE TYPE settlement_status AS ENUM ('pending', 'confirmed');
  EXCEPTION WHEN duplicate_object THEN null;
  END $$`,
  `CREATE TABLE IF NOT EXISTS restaurants (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    area TEXT NOT NULL DEFAULT '',
    cuisine TEXT NOT NULL DEFAULT '',
    delivery_fee INTEGER NOT NULL DEFAULT 150,
    min_order INTEGER NOT NULL DEFAULT 0,
    is_open INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS menu_items (
    id SERIAL PRIMARY KEY,
    restaurant_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price INTEGER NOT NULL,
    available INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS riders (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    vehicle TEXT NOT NULL DEFAULT 'Bike',
    area TEXT NOT NULL DEFAULT '',
    status rider_status NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS orders (
    id SERIAL PRIMARY KEY,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    address TEXT NOT NULL,
    area TEXT NOT NULL DEFAULT '',
    restaurant_id INTEGER NOT NULL,
    restaurant_name TEXT NOT NULL,
    items_json TEXT NOT NULL,
    subtotal INTEGER NOT NULL,
    delivery_fee INTEGER NOT NULL,
    total INTEGER NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    status order_status NOT NULL DEFAULT 'new',
    rider_id INTEGER,
    rider_name TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS menu_items_restaurant_id_idx ON menu_items (restaurant_id)`,
  `CREATE INDEX IF NOT EXISTS orders_restaurant_id_idx ON orders (restaurant_id)`,
  `CREATE INDEX IF NOT EXISTS orders_customer_phone_idx ON orders (customer_phone)`,
  `CREATE INDEX IF NOT EXISTS orders_status_idx ON orders (status)`,
  // Part 2 — online payment columns + settlements table.
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_method payment_method NOT NULL DEFAULT 'cod'`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_txn_id TEXT NOT NULL DEFAULT ''`,
  `CREATE TABLE IF NOT EXISTS settlements (
    id SERIAL PRIMARY KEY,
    rider_id INTEGER NOT NULL,
    rider_name TEXT NOT NULL DEFAULT '',
    method settlement_method NOT NULL,
    txn_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    status settlement_status NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    confirmed_at TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS settlements_rider_id_idx ON settlements (rider_id)`,
  `CREATE INDEX IF NOT EXISTS settlements_status_idx ON settlements (status)`,
  // Restaurant location (2026-12-03) — exact address + Google Maps link.
  `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS address TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS maps_url TEXT NOT NULL DEFAULT ''`,
  // Customer GPS location (2026-12-03) — nullable.
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_lat DOUBLE PRECISION`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_lng DOUBLE PRECISION`,
  // Vendor login + "ready" status (split 2026-12-03).
  // NOTE: ALTER TYPE ... ADD VALUE cannot run inside a transaction block;
  // migrate() executes each statement separately, so this is safe.
  `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS vendor_pin TEXT NOT NULL DEFAULT ''`,
  `ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'ready'`,
  // Foodpanda-style CORE (2026-12-03): ratings, deals, item options,
  // reviews, fee breakdown. Purane rows ke liye safe defaults hain.
  `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS rating DOUBLE PRECISION NOT NULL DEFAULT 0`,
  `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS review_count INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS delivery_time_min INTEGER NOT NULL DEFAULT 25`,
  `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS delivery_time_max INTEGER NOT NULL DEFAULT 40`,
  `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS discount_percent INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS voucher_code TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION`,
  `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION`,
  `ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS options_json TEXT NOT NULL DEFAULT '[]'`,
  `CREATE TABLE IF NOT EXISTS reviews (
    id SERIAL PRIMARY KEY,
    restaurant_id INTEGER NOT NULL,
    reviewer_name TEXT NOT NULL,
    rating INTEGER NOT NULL,
    comment TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS reviews_restaurant_id_idx ON reviews (restaurant_id)`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS platform_fee INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS vat INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount_amount INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS cutlery INTEGER NOT NULL DEFAULT 1`,
  // Rider login (2026-12-27): mobile PIN + rider ka apna password.
  `ALTER TABLE riders ADD COLUMN IF NOT EXISTS password_hash TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE riders ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMP`,
  // Online/Offline pill (2026-12-29): default online, purane riders safe.
  `ALTER TABLE riders ADD COLUMN IF NOT EXISTS is_online INTEGER NOT NULL DEFAULT 1`,
  `CREATE TABLE IF NOT EXISTS rider_otps (
    id SERIAL PRIMARY KEY,
    rider_id INTEGER NOT NULL,
    code_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    used INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS rider_otps_rider_id_idx ON rider_otps (rider_id)`,
  `CREATE TABLE IF NOT EXISTS rider_sessions (
    id SERIAL PRIMARY KEY,
    rider_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS rider_sessions_token_hash_idx ON rider_sessions (token_hash)`,
  // Menu food photos (2026-12-27): dish + restaurant photo data URLs.
  `ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS photo_url TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS photo_url TEXT NOT NULL DEFAULT ''`,
  // Rider accept/pickup tracking (2026-12-28): Owner tab par dikhe Rider
  // ne accept/pickup/deliver kab kiya. Nullable — purane orders safe.
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS rider_accepted_at TIMESTAMP`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS rider_picked_up_at TIMESTAMP`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS rider_delivered_at TIMESTAMP`,
  // Vendor tracking (2026-12-28): accept/preparing/ready ke waqt.
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS vendor_accepted_at TIMESTAMP`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS vendor_preparing_at TIMESTAMP`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS vendor_ready_at TIMESTAMP`,
  // Vendor session token (2026-12-28): PIN ek dafa, token 90 din.
  `CREATE TABLE IF NOT EXISTS vendor_sessions (
    id SERIAL PRIMARY KEY,
    restaurant_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS vendor_sessions_token_hash_idx ON vendor_sessions (token_hash)`,
  `CREATE INDEX IF NOT EXISTS vendor_sessions_restaurant_id_idx ON vendor_sessions (restaurant_id)`,
  // Rating delivered order se judi (2026-12-28): ek order par ek hi rating.
  `ALTER TABLE reviews ADD COLUMN IF NOT EXISTS order_id INTEGER`,
  `CREATE UNIQUE INDEX IF NOT EXISTS reviews_order_id_uidx ON reviews (order_id) WHERE order_id IS NOT NULL`,
  // Payment ledger (2026-12-28): vendor commission (default 0% — pura
  // khana ka paisa vendor ko), delivery snapshot, payments + FIFO
  // allocations, purane delivered orders ka backfill.
  `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS commission_percent INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS vendor_net_amount INTEGER`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS commission_percent INTEGER`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS rider_pay_amount INTEGER`,
  `CREATE TABLE IF NOT EXISTS payments (
    id SERIAL PRIMARY KEY,
    payee_type TEXT NOT NULL,
    restaurant_id INTEGER,
    rider_id INTEGER,
    payee_name TEXT NOT NULL DEFAULT '',
    amount INTEGER NOT NULL,
    method TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS payments_restaurant_id_idx ON payments (restaurant_id)`,
  `CREATE INDEX IF NOT EXISTS payments_rider_id_idx ON payments (rider_id)`,
  `CREATE TABLE IF NOT EXISTS payment_allocations (
    id SERIAL PRIMARY KEY,
    payment_id INTEGER NOT NULL,
    order_id INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS payment_allocations_order_id_idx ON payment_allocations (order_id)`,
  `CREATE INDEX IF NOT EXISTS payment_allocations_payment_id_idx ON payment_allocations (payment_id)`,
  // Backfill: purane delivered orders ledger mein aayen (commission 0
  // par vendor net = subtotal, rider pay Rs 100). Cancelled kabhi nahi.
  `UPDATE orders SET vendor_net_amount = subtotal, commission_percent = 0
     WHERE status = 'delivered' AND vendor_net_amount IS NULL`,
  `UPDATE orders SET rider_pay_amount = 100
     WHERE status = 'delivered' AND rider_pay_amount IS NULL`,
  // Return-to-vendor (2026-12-29): purani rows ko safe defaults milte
  // hain (return_state 'none'), koi purana order return mein nahi jata.
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS return_state TEXT NOT NULL DEFAULT 'none'`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS return_reason TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS return_note TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS return_photo_url TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS return_requested_at TIMESTAMP`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS return_proof_at TIMESTAMP`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS return_confirmed_at TIMESTAMP`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS return_confirmed_by TEXT NOT NULL DEFAULT ''`,
  // Dispatch requests (2026-12-29): rider ka masla -> Owner ka faisla.
  `CREATE TABLE IF NOT EXISTS dispatch_requests (
    id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL,
    rider_id INTEGER NOT NULL,
    rider_name TEXT NOT NULL DEFAULT '',
    restaurant_id INTEGER NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open',
    owner_reply TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS dispatch_requests_order_id_idx ON dispatch_requests (order_id)`,
  `CREATE INDEX IF NOT EXISTS dispatch_requests_rider_id_idx ON dispatch_requests (rider_id)`,
  `CREATE INDEX IF NOT EXISTS dispatch_requests_status_idx ON dispatch_requests (status)`,
];

async function migrate(db: AppDb): Promise<void> {
  for (const stmt of MIGRATION_STATEMENTS) {
    await db.execute(sql.raw(stmt));
  }
}

export async function openDb(): Promise<DbHandle> {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  if (process.env.PG_LITE === "1" || databaseUrl.startsWith("pglite:")) {
    const dataDir = databaseUrl.startsWith("pglite:")
      ? databaseUrl.slice("pglite:".length) || undefined
      : process.env.PG_LITE_DIR || undefined;
    const client = new PGlite(dataDir);
    await client.waitReady;
    const db = drizzlePglite(client, { schema });
    await migrate(db);
    return { db, kind: "pglite", close: async () => client.close() };
  }
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL set nahi hai. Production mein Neon ka connection string dein, ya local testing ke liye PG_LITE=1 lagayein.",
    );
  }
  const pool = new Pool({ connectionString: databaseUrl, max: 5 });
  const db = drizzlePg(pool, { schema });
  await migrate(db);
  return { db, kind: "postgres", close: async () => pool.end() };
}
