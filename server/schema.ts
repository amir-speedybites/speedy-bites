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
  // Foodpanda-style CORE (2026-12-03): rating + review count (reviews se
  // compute hota hai), delivery time window, auto-applied deal (% off) +
  // voucher code, aur optional GPS coords (Distance sort ke liye).
  rating: doublePrecision("rating").notNull().default(0),
  reviewCount: integer("review_count").notNull().default(0),
  deliveryTimeMin: integer("delivery_time_min").notNull().default(30),
  deliveryTimeMax: integer("delivery_time_max").notNull().default(45),
  discountPercent: integer("discount_percent").notNull().default(0),
  voucherCode: text("voucher_code").notNull().default(""),
  // Menu food photos (2026-12-27): restaurant banner photo data URL.
  photoUrl: text("photo_url").notNull().default(""),
  // Payment ledger (2026-12-28): vendor commission %, default 0.
  commissionPercent: integer("commission_percent").notNull().default(0),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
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
  // Foodpanda-style CORE (2026-12-03): menu category (tabs + counts) aur
  // item customisation options — JSON: [{group, required, choices:
  // [{name, price}]}].
  category: text("category").notNull().default(""),
  optionsJson: text("options_json").notNull().default("[]"),
  // Menu food photos (2026-12-27): dish photo data URL (max ~300KB).
  photoUrl: text("photo_url").notNull().default(""),
  createdAt: timestamp("created_at")
    .notNull()
    .$defaultFn(() => new Date()),
});

// Foodpanda-style CORE (2026-12-03): customer reviews — "Customers kya
// kehte hain" section. Rating + review_count restaurants table par
// addReview se update hote hain (average, 1 decimal).
export const reviews = pgTable("reviews", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").notNull(),
  // Rating asal delivered order se judi (2026-12-28): ek order, ek rating.
  orderId: integer("order_id"),
  reviewerName: text("reviewer_name").notNull(),
  rating: integer("rating").notNull(),
  comment: text("comment").notNull().default(""),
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
  passwordHash: text("password_hash").notNull().default(""),
  lastLoginAt: timestamp("last_login_at"),
  // Online/Offline pill (2026-12-29 map wali Rider app): 1 online, 0 offline.
  isOnline: integer("is_online").notNull().default(1),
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
  // Foodpanda-style CORE (2026-12-03): fee breakdown — subtotal DISCOUNTED
  // items ka sum hai; discount_amount = original - discounted.
  // total = subtotal + platform_fee + vat + delivery_fee.
  platformFee: integer("platform_fee").notNull().default(0),
  vat: integer("vat").notNull().default(0),
  discountAmount: integer("discount_amount").notNull().default(0),
  // Cutlery toggle (cart): 1 = cutlery chahiye (default), 0 = nahi chahiye.
  cutlery: integer("cutlery").notNull().default(1),
  note: text("note").notNull().default(""),
  status: orderStatusEnum("status").notNull().default("new"),
  riderId: integer("rider_id"),
  riderName: text("rider_name").notNull().default(""),
  // Rider accept/pickup tracking (2026-12-28) — nullable, purane orders null.
  riderAcceptedAt: timestamp("rider_accepted_at"),
  riderPickedUpAt: timestamp("rider_picked_up_at"),
  riderDeliveredAt: timestamp("rider_delivered_at"),
  vendorAcceptedAt: timestamp("vendor_accepted_at"),
  vendorPreparingAt: timestamp("vendor_preparing_at"),
  vendorReadyAt: timestamp("vendor_ready_at"),
  // Return-to-vendor (2026-12-29): status 'cancelled' rehta hai, ye
  // columns wapas pohanchane ka flow chalate hain. return_state:
  // none | returning | proof_uploaded | confirmed (TEXT, SQLite jaisa).
  returnState: text("return_state").notNull().default("none"),
  returnReason: text("return_reason").notNull().default(""),
  returnNote: text("return_note").notNull().default(""),
  returnPhotoUrl: text("return_photo_url").notNull().default(""),
  returnRequestedAt: timestamp("return_requested_at"),
  returnProofAt: timestamp("return_proof_at"),
  returnConfirmedAt: timestamp("return_confirmed_at"),
  returnConfirmedBy: text("return_confirmed_by").notNull().default(""),
  // Payment ledger snapshot (2026-12-28), delivery par fix, nullable.
  vendorNetAmount: integer("vendor_net_amount"),
  commissionPercent: integer("commission_percent"),
  riderPayAmount: integer("rider_pay_amount"),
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

export const riderOtps = pgTable("rider_otps", {
  id: serial("id").primaryKey(),
  riderId: integer("rider_id").notNull(),
  codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").notNull().default(0),
  used: integer("used").notNull().default(0),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().$defaultFn(() => new Date()),
});

export const vendorSessions = pgTable("vendor_sessions", {
  id: serial("id").primaryKey(),
  restaurantId: integer("restaurant_id").notNull(),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().$defaultFn(() => new Date()),
});

export const riderSessions = pgTable("rider_sessions", {
  id: serial("id").primaryKey(),
  riderId: integer("rider_id").notNull(),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().$defaultFn(() => new Date()),
});

// Payment ledger (2026-12-28): owner → vendor/rider payments + FIFO
// allocations on delivered orders.
export const payments = pgTable("payments", {
  id: serial("id").primaryKey(),
  payeeType: text("payee_type").notNull(),
  restaurantId: integer("restaurant_id"),
  riderId: integer("rider_id"),
  payeeName: text("payee_name").notNull().default(""),
  amount: integer("amount").notNull(),
  method: text("method").notNull(),
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at").notNull().$defaultFn(() => new Date()),
});

export const paymentAllocations = pgTable("payment_allocations", {
  id: serial("id").primaryKey(),
  paymentId: integer("payment_id").notNull(),
  orderId: integer("order_id").notNull(),
  amount: integer("amount").notNull(),
  createdAt: timestamp("created_at").notNull().$defaultFn(() => new Date()),
});

// Dispatch requests (2026-12-29): rider ka masla -> Owner ka faisla
// (cancel + return, ya delivery jaari). Status TEXT: open |
// cancelled_order | continue_delivery | closed.
export const dispatchRequests = pgTable("dispatch_requests", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull(),
  riderId: integer("rider_id").notNull(),
  riderName: text("rider_name").notNull().default(""),
  restaurantId: integer("restaurant_id").notNull(),
  reason: text("reason").notNull().default(""),
  note: text("note").notNull().default(""),
  status: text("status").notNull().default("open"),
  ownerReply: text("owner_reply").notNull().default(""),
  createdAt: timestamp("created_at").notNull().$defaultFn(() => new Date()),
  resolvedAt: timestamp("resolved_at"),
});
