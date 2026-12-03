// Speedy Bites — Postgres schema (Neon / Render).
//
// SQLite schema (server/src/schema.ts in the artifact) ka 1:1 port hai:
// wahi table names, wahi column names, wahi JS types. Sirf farq:
// - id: serial (Postgres) instead of autoincrement integer
// - created_at / updated_at: timestamp (Date) instead of integer ms
// - is_open / available: integer 0/1 hi rakhe gaye hain (boolean nahi),
//   kyunke actions.ts mein `isOpen !== 1` jaisi comparisons hain.
// Is liye actions.ts bina kisi tabdeeli ke is schema par chalta hai.

import { doublePrecision, integer, pgEnum, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

// Postgres enums — wahi values jo SQLite schema mein text enum thin. Is se
// drizzle row.status ko union type samajhta hai (actions.ts ka toOrder
// bina cast ke chalta hai).
export const orderStatusEnum = pgEnum("order_status", [
  "new",
  "accepted",
  "preparing",
  "ready",
  "on_the_way",
  "delivered",
  "cancelled",
]);

export const paymentMethodEnum = pgEnum("payment_method", ["cod", "online"]);

export const settlementMethodEnum = pgEnum("settlement_method", [
  "jazzcash",
  "easypaisa",
  "sadapay",
]);

export const settlementStatusEnum = pgEnum("settlement_status", ["pending", "confirmed"]);

export const riderStatusEnum = pgEnum("rider_status", ["pending", "approved", "rejected"]);

export const restaurants = pgTable("restaurants", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  area: text("area").notNull().default(""),
  cuisine: text("cuisine").notNull().default(""),
  // Restaurant location (2026-12-03): exact address + Google Maps link.
  address: text("address").notNull().default(""),
  mapsUrl: text("maps_url").notNull().default(""),
  // Vendor login (split 2026-12-03): restaurant phone + owner-set PIN.
  // PIN sirf vendorLogin / requireVendor mein check hota hai, kabhi
  // response mein nahi aata.
  phone: text("phone").notNull().default(""),
  vendorPin: text("vendor_pin").notNull().default(""),
  deliveryFee: integer("delivery_fee").notNull().default(150),
  minOrder: integer("min_order").notNull().default(0),
  isOpen: integer("is_open").notNull().default(1),
  createdAt: timestamp("created_at")
    .notNull()
    .$defaultFn(() => new Date()),
});

export const menuItems = pgTable("menu_items", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  price: integer("price").notNull(),
  available: integer("available").notNull().default(1),
  createdAt: timestamp("created_at")
    .notNull()
    .$defaultFn(() => new Date()),
});

export const riders = pgTable("riders", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  vehicle: text("vehicle").notNull().default("Bike"),
  area: text("area").notNull().default(""),
  status: riderStatusEnum("status").notNull().default("pending"),
  createdAt: timestamp("created_at")
    .notNull()
    .$defaultFn(() => new Date()),
});

export const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  customerName: text("customer_name").notNull(),
  customerPhone: text("customer_phone").notNull(),
  address: text("address").notNull(),
  // Customer GPS location (2026-12-03): nullable, purane orders ke liye khaali.
  customerLat: doublePrecision("customer_lat"),
  customerLng: doublePrecision("customer_lng"),
  area: text("area").notNull().default(""),
  restaurantId: integer("restaurant_id").notNull(),
  restaurantName: text("restaurant_name").notNull(),
  itemsJson: text("items_json").notNull(),
  subtotal: integer("subtotal").notNull(),
  deliveryFee: integer("delivery_fee").notNull(),
  total: integer("total").notNull(),
  note: text("note").notNull().default(""),
  status: orderStatusEnum("status").notNull().default("new"),
  riderId: integer("rider_id"),
  riderName: text("rider_name").notNull().default(""),
  // Part 2 — customer payment: "cod" (default) ya "online" (manual transfer).
  paymentMethod: paymentMethodEnum("payment_method").notNull().default("cod"),
  paymentTxnId: text("payment_txn_id").notNull().default(""),
  createdAt: timestamp("created_at")
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: timestamp("updated_at")
    .notNull()
    .$defaultFn(() => new Date()),
});

// Part 2 — rider settlement requests (rider → owner, online payment).
export const settlements = pgTable("settlements", {
  id: serial("id").primaryKey(),
  riderId: integer("rider_id").notNull(),
  riderName: text("rider_name").notNull().default(""),
  method: settlementMethodEnum("method").notNull(),
  txnId: text("txn_id").notNull(),
  amount: integer("amount").notNull(),
  status: settlementStatusEnum("status").notNull().default("pending"),
  createdAt: timestamp("created_at")
    .notNull()
    .$defaultFn(() => new Date()),
  confirmedAt: timestamp("confirmed_at"),
});
