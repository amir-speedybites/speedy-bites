// GENERATED — DO NOT EDIT BY HAND.
// @ts-nocheck — generated snapshot hai; types artifact source
// (server/src/actions.ts) mein check hote hain, yahan sirf runtime chalta hai.
// Source: ~/workspace/ts-spaces/food-delivery-app/server/src/actions.ts
// (Speedy Bites artifact). Re-sync with: bun tools/sync-actions.mjs
//
// Farq sirf itna hai: @hatch/space-sdk ki jagah neeche aik chhota shim hai
// (defineAction + z). Baqi logic — validation, queries, Urdu error
// messages — bilkul waisa hi hai jaisa artifact mein hai.
//
// NOTE: verifyOwnerPin / ownerStatus ke handlers yahan Muse runtime ke liye
// fallback hain. Standalone server (server.ts) in dono actions ko HTTP layer
// par intercept karta hai: PIN milne par HttpOnly Owner cookie lagata hai aur
// ownerStatus cookie se check karta hai. Is liye in ke handlers standalone
// mein kabhi nahi chalte.

import { z } from "zod";

// Standalone shim — @hatch/space-sdk ka defineAction sirf spec object ko
// wrap karta hai (dekhein node_modules/@hatch/space-sdk/dist/server-contract.js).
type ActionSpec = {
  request: z.ZodTypeAny;
  response: z.ZodTypeAny;
  description?: string;
  // Handlers ko SDK ki tarah loosely type kiya gaya hai — asal ctx server.ts
  // se aata hai ({ db, invalidateQueries }), args zod request schema se.
  handler: (ctx: any, args: any) => unknown;
};
function defineAction<T extends ActionSpec>(spec: T) {
  return {
    __brand: "@hatch/space-sdk/Action/v1",
    request: spec.request,
    response: spec.response,
    ...(spec.description !== undefined ? { description: spec.description } : {}),
    handler: spec.handler,
  };
}
import { and, asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";

// Part 2 — business constants.
// Rider cash limit: pending cash Rs 5000 hote hi naye orders band.
// Rider pay: har delivered order you get fix Rs 100.
// Online payment number: JazzCash / Easypaisa / SadaPay — teeno par aik hi number.
export const RIDER_CASH_LIMIT = 5000;
export const RIDER_PAY_PER_ORDER = 100;
export const PAYMENT_NUMBER = "03034351355";
export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  jazzcash: "JazzCash",
  easypaisa: "Easypaisa",
  sadapay: "SadaPay",
};

// Foodpanda-style CORE (2026-12-03) — fee breakdown.
// Platform Fee: har order you get flat Rs 20. VAT: 5% (discounted subtotal +
// platform fee) par, nearest rupee. Delivery Fee: Rs 150 fixed (kabhi nahi
// badla). Total = subtotal + platform_fee + vat + delivery_fee.
// Client (customer App.tsx) mein yehi formula mirror hai — badlo to dono
// jagah badlo, aur e2e totals dobara compute karo.
export const PLATFORM_FEE = 20;
export const VAT_RATE = 0.05;

// Deal (% off) ke baad aik item price — per-item round, taake dikhai
// gayi qeemat aur cart ka hisaab bilkul milen.
export function discountedPrice(price: number, discountPercent: number): number {
  if (!discountPercent) return price;
  return Math.max(0, Math.round((price * (100 - discountPercent)) / 100));
}

export function computeOrderFees(discountedSubtotal: number, deliveryFee: number): {
  platformFee: number;
  vat: number;
  total: number;
} {
  const platformFee = PLATFORM_FEE;
  const vat = Math.round((discountedSubtotal + platformFee) * VAT_RATE);
  return { platformFee, vat, total: discountedSubtotal + platformFee + vat + deliveryFee };
}

// Item customisation options — menu_items.options_json mein JSON string.
// [{group: "Spicy", required: true, choices: [{name: "Mild", price: 0}]}]
export const itemOptionGroupShape = z.object({
  group: z.string().trim().min(1).max(60),
  required: z.boolean().default(false),
  choices: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(60),
        price: z.number().int().min(0).max(100000).default(0),
      }),
    )
    .min(1)
    .max(20),
});

export type ItemOptionGroup = z.infer<typeof itemOptionGroupShape>;

export function parseItemOptions(json: string): ItemOptionGroup[] {
  try {
    const v: unknown = JSON.parse(json || "[]");
    if (!Array.isArray(v)) return [];
    return v
      .filter(
        (g): g is ItemOptionGroup =>
          typeof g === "object" &&
          g !== null &&
          typeof (g as { group?: unknown }).group === "string" &&
          Array.isArray((g as { choices?: unknown }).choices),
      )
      .map((g) => ({
        group: g.group,
        required: g.required === true,
        choices: g.choices
          .filter(
            (c): c is { name: string; price: number } =>
              typeof c === "object" &&
              c !== null &&
              typeof (c as { name?: unknown }).name === "string",
          )
          .map((c) => ({
            name: c.name,
            price: typeof c.price === "number" ? c.price : 0,
          })),
      }))
      .filter((g) => g.choices.length > 0);
  } catch {
    return [];
  }
}

const okResponse = z.object({ ok: z.literal(true) });

const restaurantShape = z.object({
  id: z.number(),
  name: z.string(),
  area: z.string(),
  cuisine: z.string(),
  // Vendor login (split 2026-12-03): restaurant ka business phone — ye
  // login identifier hai (username jaisa), secret nahi; Owner card par
  // dikhata hai aur customer restaurant ko call kar sakta hai. PIN
  // kabhi kisi response mein nahi aata.
  phone: z.string(),
  // Restaurant location (2026-12-03): exact address + Google Maps link.
  address: z.string(),
  maps_url: z.string(),
  delivery_fee: z.number(),
  min_order: z.number(),
  is_open: z.boolean(),
  // Foodpanda-style CORE (2026-12-03): rating (0 = abhi koi rating nahi),
  // review count, delivery time window, auto-applied deal + voucher code,
  // aur optional GPS coords (Distance sort ke liye).
  rating: z.number(),
  review_count: z.number(),
  delivery_time_min: z.number(),
  delivery_time_max: z.number(),
  discount_percent: z.number(),
  voucher_code: z.string(),
  // Menu food photos (2026-12-27): banner photo data URL, "" = none.
  photo_url: z.string(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
});

const menuItemShape = z.object({
  id: z.number(),
  restaurant_id: z.number(),
  name: z.string(),
  description: z.string(),
  price: z.number(),
  available: z.boolean(),
  // Foodpanda-style CORE (2026-12-03): menu category (tabs + counts) aur
  // customisation option groups (khali = quick-add item).
  category: z.string(),
  options: z.array(itemOptionGroupShape),
  // Menu food photos (2026-12-27): dish photo data URL, "" = none.
  photo_url: z.string(),
});

// Menu food photos (2026-12-27): photo chhoti JPEG/PNG data URL hoti hai
// (client 800px par compress karke bhejta hai). Empty = photo remove.
// ~400k chars ≈ 300KB — is se bari photo DB/customer load dono ke liye buri.
const PHOTO_MAX_CHARS = 400_000;
function validatePhotoUrl(photoUrl: string): string {
  if (!photoUrl) return "";
  if (photoUrl.length > PHOTO_MAX_CHARS) {
    throw new Error("Photo is too large. Please choose a smaller photo.");
  }
  if (
    !photoUrl.startsWith("data:image/jpeg;base64,") &&
    !photoUrl.startsWith("data:image/png;base64,")
  ) {
    throw new Error("Please choose a photo (JPG or PNG image).");
  }
  return photoUrl;
}

// Customer review — "What customers say" section.
const reviewShape = z.object({
  id: z.number(),
  restaurant_id: z.number(),
  reviewer_name: z.string(),
  rating: z.number(),
  comment: z.string(),
  created_at: z.string(),
});

const riderShape = z.object({
  id: z.number(),
  name: z.string(),
  phone: z.string(),
  vehicle: z.string(),
  area: z.string(),
  status: z.enum(["pending", "approved", "rejected"]),
  created_at: z.string(),
  // Part 2 — rider ka cash hisaab (computed, neeche riderMoney se).
  pending_cash: z.number(),
  delivered_count: z.number(),
  earnings: z.number(),
  blocked: z.boolean(),
  // Rider login (2026-12-27): password set ya nahi + aakhri login.
  has_password: z.boolean(),
  last_login_at: z.string().nullable(),
  // Map wali Rider app (2026-12-29): Online/Offline pill ki asal halat.
  // Offline rider ko naya order auto-assign nahi hota.
  is_online: z.boolean().default(true),
});

const settlementShape = z.object({
  id: z.number(),
  rider_id: z.number(),
  rider_name: z.string(),
  method: z.enum(["jazzcash", "easypaisa", "sadapay"]),
  txn_id: z.string(),
  amount: z.number(),
  status: z.enum(["pending", "confirmed"]),
  created_at: z.string(),
});

const orderItemShape = z.object({
  name: z.string(),
  price: z.number(),
  qty: z.number(),
  // Foodpanda-style CORE (2026-12-03): customised line ka snapshot — deal
  // se pehle ki original unit price, chune hue options, special
  // instructions, aur "if item is unavailable" pasand. Past orders
  // mein ye fields nahi hoti (optional, default se bhar jate hain).
  original_price: z.number().optional(),
  options: z
    .array(z.object({ group: z.string(), choice: z.string(), price: z.number() }))
    .optional(),
  instructions: z.string().optional(),
  if_unavailable: z.string().optional(),
});

const orderShape = z.object({
  id: z.number(),
  customer_name: z.string(),
  customer_phone: z.string(),
  address: z.string(),
  area: z.string(),
  // Customer GPS location (2026-12-03): nullable — bina GPS wale orders
  // mein null aata hai, rider phir typed address se Maps kholta hai.
  customer_lat: z.number().nullable(),
  customer_lng: z.number().nullable(),
  restaurant_id: z.number(),
  restaurant_name: z.string(),
  // Restaurant location (2026-12-03) — riderOrders bharta hai; baaki
  // actions mein khaali rehta hai (purane orders / bina-address restaurants).
  restaurant_address: z.string().default(""),
  restaurant_maps_url: z.string().default(""),
  // Restaurant GPS pin (2026-12-29 map wali Rider app): riderOrders
  // bharta hai; null ho to pin nahi lagta, address + navigation kaafi hai.
  restaurant_lat: z.number().nullable().default(null),
  restaurant_lng: z.number().nullable().default(null),
  items: z.array(orderItemShape),
  subtotal: z.number(),
  delivery_fee: z.number(),
  total: z.number(),
  // Foodpanda-style CORE (2026-12-03): fee breakdown — subtotal DISCOUNTED
  // sum hai; discount_amount = original - discounted. Cutlery: 1 = chahiye.
  platform_fee: z.number(),
  vat: z.number(),
  discount_amount: z.number(),
  cutlery: z.boolean(),
  note: z.string(),
  status: z.enum([
    "new",
    "accepted",
    "preparing",
    "ready",
    "on_the_way",
    "delivered",
    "cancelled",
  ]),
  rider_id: z.number().nullable(),
  rider_name: z.string(),
  // Rider accept/pickup tracking (2026-12-28): null = ye step abhi nahi
  // hua (ya purana order hai jis mein record nahi tha).
  rider_accepted_at: z.string().nullable().default(null),
  rider_picked_up_at: z.string().nullable().default(null),
  rider_delivered_at: z.string().nullable().default(null),
  vendor_accepted_at: z.string().nullable().default(null),
  vendor_preparing_at: z.string().nullable().default(null),
  vendor_ready_at: z.string().nullable().default(null),
  payment_method: z.enum(["cod", "online"]),
  payment_txn_id: z.string(),
  created_at: z.string(),
  // Tracking (2026-12-22): aakhri status change ka waqt — customer/rider
  // ko "aakhri update" dikhane ke liye.
  updated_at: z.string().default(""),
  // Customer ne is delivered order ko rating di ya nahi (2026-12-28).
  rated: z.boolean().default(false),
  // Return-to-vendor (2026-12-29): khana restaurant wapas gaya ya nahi.
  // status 'cancelled' rehta hai; ye fields flow batate hain. Photo
  // sirf owner/vendor/rider lists mein jati hai — trackOrders customer
  // ko return_photo_url khaali bhejta hai.
  return_state: z
    .enum(["none", "returning", "proof_uploaded", "confirmed"])
    .default("none"),
  return_reason: z.string().default(""),
  return_note: z.string().default(""),
  return_photo_url: z.string().default(""),
  return_requested_at: z.string().nullable().default(null),
  return_proof_at: z.string().nullable().default(null),
  return_confirmed_at: z.string().nullable().default(null),
  return_confirmed_by: z.string().default(""),
});

// Dispatch request (2026-12-29): rider ka masla, Owner ka faisla.
// restaurant/customer/order fields lookup se bharte hain taake Owner
// app bell/badge + card seedha isi response se bana sake.
const dispatchRequestShape = z.object({
  id: z.number(),
  order_id: z.number(),
  rider_id: z.number(),
  rider_name: z.string().default(""),
  restaurant_id: z.number(),
  restaurant_name: z.string().default(""),
  customer_name: z.string().default(""),
  customer_phone: z.string().default(""),
  order_status: z.string().default(""),
  reason: z.string().default(""),
  note: z.string().default(""),
  status: z
    .enum(["open", "cancelled_order", "continue_delivery", "closed"])
    .default("open"),
  owner_reply: z.string().default(""),
  created_at: z.string(),
  resolved_at: z.string().nullable().default(null),
});

type OrderRow = typeof schema.orders.$inferSelect;
type SettlementRow = typeof schema.settlements.$inferSelect;

function toSettlement(row: SettlementRow): z.infer<typeof settlementShape> {
  return {
    id: row.id,
    rider_id: row.riderId,
    rider_name: row.riderName,
    method: row.method,
    txn_id: row.txnId,
    amount: row.amount,
    status: row.status,
    created_at: row.createdAt.toISOString(),
  };
}

// Part 2 — rider ka cash hisaab.
// pending_cash = delivered COD orders ka total (rider ke paas cash) −
// confirmed settlements. Online-paid orders mein rider cash nahi leta,
// is liye wo pending mein nahi aate. Earnings = delivered orders × Rs 100.
async function riderMoney(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  riderId: number,
): Promise<{
  pendingCash: number;
  deliveredCount: number;
  earnings: number;
  earningPaid: number;
  earningPending: number;
  blocked: boolean;
}> {
  const ords: (typeof schema.orders.$inferSelect)[] = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.riderId, riderId));
  const delivered = ords.filter((o) => o.status === "delivered");
  const codCash = delivered
    .filter((o) => o.paymentMethod === "cod")
    .reduce((s, o) => s + o.total, 0);
  const settledRows: (typeof schema.settlements.$inferSelect)[] = await db
    .select()
    .from(schema.settlements)
    .where(
      and(
        eq(schema.settlements.riderId, riderId),
        eq(schema.settlements.status, "confirmed"),
      ),
    );
  const settledTotal = settledRows.reduce((s, x) => s + x.amount, 0);
  const pendingCash = Math.max(0, codCash - settledTotal);
  const deliveredCount = delivered.length;
  const earnings = delivered.reduce((s, o) => s + riderPayOf(o), 0);
  const paidByOrder = await paidByOrderFor(db, "rider");
  const earningPaid = delivered.reduce(
    (s, o) => s + Math.min(paidByOrder.get(o.id) ?? 0, riderPayOf(o)),
    0,
  );
  return {
    pendingCash,
    deliveredCount,
    earnings,
    earningPaid,
    earningPending: Math.max(0, earnings - earningPaid),
    blocked: pendingCash >= RIDER_CASH_LIMIT,
  };
}

// ---- Payment ledger (2026-12-28) ----
// Aamir ka faisla: commission 0% — pura khana ka paisa vendor ko,
// taake vendor khushi se restaurant add karwaye. Rate per-vendor
// editable hai (Owner Payments tab), default 0, chhupa katauti nahi.
// Hisaab: customer total = khana (discounted subtotal) + platform 20
// + VAT + delivery 150. Vendor payable = subtotal − commission%.
// Rider payable = Rs 100/delivered. Owner bachat/order = 70 +
// commission. VAT tax ki amanat hai, bachat mein nahi gina jata.
// Discount vendor bear karta hai (subtotal discounted hi base hai).

// Pakistan time (UTC+5, DST nahi) mein din ki shuruaat — server UTC
// par chalta hai, is liye "aaj" ka hisaab yahan se lo.
function karachiStartOfDay(now = new Date()): Date {
  const PKT_MS = 5 * 60 * 60 * 1000;
  const pkt = new Date(now.getTime() + PKT_MS);
  pkt.setUTCHours(0, 0, 0, 0);
  return new Date(pkt.getTime() - PKT_MS);
}

type LedgerOrder = typeof schema.orders.$inferSelect;
function vendorNetOf(o: LedgerOrder): number {
  return o.vendorNetAmount ?? o.subtotal;
}
function riderPayOf(o: LedgerOrder): number {
  return o.riderPayAmount ?? RIDER_PAY_PER_ORDER;
}
function commissionOf(o: LedgerOrder): number {
  return o.subtotal - vendorNetOf(o);
}
function deliveredAtOf(o: LedgerOrder): Date {
  return o.riderDeliveredAt ?? o.updatedAt ?? o.createdAt;
}

// Har order par vendor/rider ko kitna paid ho chuka (allocations se).
async function paidByOrderFor(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  payeeType: "vendor" | "rider",
): Promise<Map<number, number>> {
  const pays = await db.select().from(schema.payments);
  const mine = new Set(
    pays.filter((x: any) => x.payeeType === payeeType).map((x: any) => x.id),
  );
  const allocs = await db.select().from(schema.paymentAllocations);
  const byOrder = new Map<number, number>();
  for (const a of allocs) {
    if (!mine.has(a.paymentId)) continue;
    byOrder.set(a.orderId, (byOrder.get(a.orderId) ?? 0) + a.amount);
  }
  return byOrder;
}

const paymentShape = z.object({
  id: z.number(),
  payee_type: z.enum(["vendor", "rider"]),
  payee_name: z.string(),
  amount: z.number(),
  method: z.enum(["cash", "jazzcash", "easypaisa", "sadapay", "bank"]),
  note: z.string(),
  created_at: z.string(),
});
function toPayment(row: typeof schema.payments.$inferSelect) {
  return {
    id: row.id,
    payee_type: row.payeeType,
    payee_name: row.payeeName,
    amount: row.amount,
    method: row.method,
    note: row.note,
    created_at: row.createdAt.toISOString(),
  };
}

// Delivery ke waqt snapshot: vendor net + commission% + rider pay fix.
// Pehle se snapshot ho to dobara nahi badalta.
async function deliverySnapshot(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  order: LedgerOrder,
): Promise<{
  vendorNetAmount: number;
  commissionPercent: number;
  riderPayAmount: number;
}> {
  if (order.vendorNetAmount !== null && order.riderPayAmount !== null) {
    return {
      vendorNetAmount: order.vendorNetAmount,
      commissionPercent: order.commissionPercent ?? 0,
      riderPayAmount: order.riderPayAmount,
    };
  }
  const rests = await db
    .select()
    .from(schema.restaurants)
    .where(eq(schema.restaurants.id, order.restaurantId))
    .limit(1);
  const pct = rests[0]?.commissionPercent ?? 0;
  return {
    vendorNetAmount: order.subtotal - Math.round((order.subtotal * pct) / 100),
    commissionPercent: pct,
    riderPayAmount: RIDER_PAY_PER_ORDER,
  };
}


// Auto-assign (2026-12-28, Aamir ki shikayat: customer order Rider app
// mein nazar hi nahi aata tha kyunke assign sirf Owner haath se karta tha
// aur riderOrders sirf assigned orders dikhata tha). Order place hotay
// hi sab se kam active orders walay approved, cash-limit se blocked-na
// rider ko assign kar do; area match ko pehle rakho. Koi rider na mile
// to order unassigned rehta hai aur riderOrders use har approved rider
// ko dikhata hai (fallback), taake order kahin phanse nahi.
async function pickAutoRider(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  area: string,
): Promise<{ id: number; name: string } | null> {
  const riders = await db
    .select()
    .from(schema.riders)
    .where(eq(schema.riders.status, "approved"));
  const candidates: { id: number; name: string; areaMatch: boolean; active: number }[] = [];
  for (const r of riders) {
    // Offline rider ko naya order nahi (2026-12-29 map wali Rider app).
    if ((r as { isOnline?: number }).isOnline === 0) continue;
    const money = await riderMoney(db, r.id);
    if (money.blocked) continue;
    const mine = await db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.riderId, r.id));
    const active = mine.filter((o: any) =>
      ["new", "accepted", "preparing", "ready", "on_the_way"].includes(o.status),
    ).length;
    candidates.push({
      id: r.id,
      name: r.name,
      areaMatch: !!area && (r.area || "").toLowerCase() === area.toLowerCase(),
      active,
    });
  }
  candidates.sort(
    (a, b) =>
      Number(b.areaMatch) - Number(a.areaMatch) || a.active - b.active || a.id - b.id,
  );
  const best = candidates[0];
  return best ? { id: best.id, name: best.name } : null;
}

// Phone normalize: 0303-4351355, +92 303 4351355 aur 03034351355 aik hi
// number hain — registration dhoondhte waqt format ka farq na pare.
function normalizePhone(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("92") && d.length > 10) d = "0" + d.slice(2);
  return d;
}

async function findRiderByPhone(db: any, phone: string) {
  const want = normalizePhone(phone);
  const rows = await db.select().from(schema.riders);
  return rows.find((r: any) => normalizePhone(r.phone) === want);
}

async function toRider(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  row: typeof schema.riders.$inferSelect,
): Promise<z.infer<typeof riderShape>> {
  const money = await riderMoney(db, row.id);
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    vehicle: row.vehicle,
    area: row.area,
    status: row.status,
    created_at: row.createdAt.toISOString(),
    pending_cash: money.pendingCash,
    delivered_count: money.deliveredCount,
    earnings: money.earnings,
    blocked: money.blocked,
    has_password: Boolean(row.passwordHash),
    last_login_at: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
    is_online: (row as { isOnline?: number }).isOnline !== 0,
  };
}


// ---- Rider login: mobile PIN (OTP) + rider ka apna password (2026-12-27) ----
// PIN 6 hindse, hash mein save, 5 minute valid, 1 ghante mein max 3.
// SMS gateway env (SMS_API_URL + SMS_API_KEY) set ho to PIN SMS se jata
// hai; na ho to jhoota "SMS bhej diya" NAHI — PIN sirf Owner tab below.
// dikhta hai (memory mein, DB mein sirf hash) aur rider ko saaf kaha
// jata hai ke PIN owner se lein.
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_PER_HOUR = 3;
const SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000; // Rider: 90 din (2026-12-28)
const pendingOtpPlain = new Map();

// WebCrypto (node:crypto import client macro ko torta hai).
function hex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function sha256(s: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))));
}
async function hashPassword(pw: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, key, 256);
  return `pbkdf2:${hex(salt)}:${hex(new Uint8Array(bits))}`;
}
async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const parts = (stored || "").split(":");
  if (parts.length !== 3 || parts[0] !== "pbkdf2") return false;
  const salt = Uint8Array.from((parts[1] as string).match(/../g) ?? [], (h) => parseInt(h, 16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, key, 256);
  return hex(new Uint8Array(bits)) === parts[2];
}
function smsConfigured(): boolean {
  return Boolean(process.env.SMS_API_URL && process.env.SMS_API_KEY);
}
async function sendSms(phone: string, message: string): Promise<boolean> {
  if (!smsConfigured()) return false;
  try {
    const res = await fetch(process.env.SMS_API_URL as string, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${process.env.SMS_API_KEY}`,
      },
      body: JSON.stringify({
        to: phone.startsWith("0") ? `92${phone.slice(1)}` : phone,
        message,
        sender: process.env.SMS_SENDER || "SpeedyBites",
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function issueRiderSession(db: any, riderId: number): Promise<string> {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await db.insert(schema.riderSessions).values({
    riderId,
    tokenHash: await sha256(token),
    expiresAt: new Date(Date.now() + SESSION_TTL_MS),
  });
  await db
    .update(schema.riders)
    .set({ lastLoginAt: new Date() })
    .where(eq(schema.riders.id, riderId));
  return token;
}

// Vendor app: PIN sirf ek dafa login par (2026-12-28, Aamir ka order
// "pin aik bar Lagay bar bar vendor ko pin na lagana pare"). vendorLogin
// phone+PIN verify karke 90 din ka session token deta hai; phone par sirf
// token save hota hai, PIN nahi. Har vendor call token se verify hoti hai;
// purana PIN rasta back-compat ke liye rakha hai. Owner PIN badlay to us
// restaurant ke saare sessions revoke ho jate hain.
const VENDOR_SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000;
async function issueVendorSession(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  restaurantId: number,
): Promise<string> {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await db.insert(schema.vendorSessions).values({
    restaurantId,
    tokenHash: await sha256(token),
    expiresAt: new Date(Date.now() + VENDOR_SESSION_TTL_MS),
  });
  return token;
}
async function requireVendor(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  restaurantId: number,
  pin: string,
  token = "",
): Promise<typeof schema.restaurants.$inferSelect> {
  const rows = await db
    .select()
    .from(schema.restaurants)
    .where(eq(schema.restaurants.id, restaurantId))
    .limit(1);
  const rest = rows[0];
  if (!rest) throw new Error("Restaurant not found.");
  if (token) {
    const sessions = await db
      .select()
      .from(schema.vendorSessions)
      .where(eq(schema.vendorSessions.tokenHash, await sha256(token)))
      .limit(1);
    const sess = sessions[0];
    if (
      !sess ||
      sess.restaurantId !== restaurantId ||
      sess.expiresAt.getTime() <= Date.now()
    ) {
      throw new Error(
        "Your vendor login has expired. Please log in again with your mobile number and PIN.",
      );
    }
    return rest;
  }
  if (!rest.vendorPin || rest.vendorPin !== pin)
    throw new Error("Wrong vendor PIN. Get the PIN from the owner.");
  return rest;
}

// Menu item waqai isi vendor ke restaurant ka hai ya nahi.
async function requireVendorItem(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  restaurantId: number,
  itemId: number,
): Promise<void> {
  const rows = await db
    .select()
    .from(schema.menuItems)
    .where(eq(schema.menuItems.id, itemId))
    .limit(1);
  const item = rows[0];
  if (!item) throw new Error("Menu item not found.");
  if (item.restaurantId !== restaurantId)
    throw new Error("This dish does not belong to your restaurant.");
}

function toMenuItem(
  i: typeof schema.menuItems.$inferSelect,
): z.infer<typeof menuItemShape> {
  return {
    id: i.id,
    restaurant_id: i.restaurantId,
    name: i.name,
    description: i.description,
    price: i.price,
    available: i.available === 1,
    category: i.category,
    options: parseItemOptions(i.optionsJson),
    photo_url: i.photoUrl ?? "",
  };
}

// Purani rows mein naye columns undefined ho sakte hain (migration se
// pehle ki row / purana client) — safe defaults, kabhi crash nahi.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function isoOrNull(v: any): string | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function returnStateOf(row: any): "none" | "returning" | "proof_uploaded" | "confirmed" {
  return ["returning", "proof_uploaded", "confirmed"].includes(row?.returnState)
    ? row.returnState
    : "none";
}

// Cancel + return (2026-12-29): order raste mein tha (on_the_way) aur
// rider assigned tha to khana rider ke paas hai — return flow shuru
// karo. Pickup se pehle cancel ho to plain cancel, koi return nahi.
// Delivered order kabhi cancel/return nahi hota.
async function cancelOrderWithReturn(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  order: any,
  reason: string,
): Promise<void> {
  if (order.status === "delivered")
    throw new Error("A delivered order cannot be cancelled or returned.");
  const now = new Date();
  const returning = order.status === "on_the_way" && order.riderId !== null;
  await db
    .update(schema.orders)
    .set({
      status: "cancelled",
      updatedAt: now,
      ...(returning
        ? {
            returnState: "returning",
            returnReason: reason,
            returnRequestedAt: now,
            returnPhotoUrl: "",
            returnProofAt: null,
            returnConfirmedAt: null,
            returnConfirmedBy: "",
          }
        : {}),
    })
    .where(eq(schema.orders.id, order.id));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toDispatch(row: any, order: any): z.infer<typeof dispatchRequestShape> {
  return {
    id: row.id,
    order_id: row.orderId,
    rider_id: row.riderId,
    rider_name: row.riderName ?? "",
    restaurant_id: row.restaurantId,
    restaurant_name: order?.restaurantName ?? "",
    customer_name: order?.customerName ?? "",
    customer_phone: order?.customerPhone ?? "",
    order_status: order?.status ?? "",
    reason: row.reason ?? "",
    note: row.note ?? "",
    status: ["cancelled_order", "continue_delivery", "closed"].includes(row.status)
      ? row.status
      : "open",
    owner_reply: row.ownerReply ?? "",
    created_at: isoOrNull(row.createdAt) ?? new Date(0).toISOString(),
    resolved_at: isoOrNull(row.resolvedAt),
  };
}

function toOrder(row: OrderRow, rated = false): z.infer<typeof orderShape> {
  let items: z.infer<typeof orderItemShape>[] = [];
  try {
    const parsed: unknown = JSON.parse(row.itemsJson);
    if (Array.isArray(parsed)) {
      items = parsed
        .filter(
          (i): i is {
            name: string;
            price: number;
            qty: number;
            original_price?: number;
            options?: { group: string; choice: string; price: number }[];
            instructions?: string;
            if_unavailable?: string;
          } =>
            typeof i === "object" &&
            i !== null &&
            typeof (i as { name?: unknown }).name === "string" &&
            typeof (i as { price?: unknown }).price === "number" &&
            typeof (i as { qty?: unknown }).qty === "number",
        )
        .map((i) => ({
          name: i.name,
          price: i.price,
          qty: i.qty,
          original_price:
            typeof i.original_price === "number" ? i.original_price : i.price,
          options: Array.isArray(i.options) ? i.options : [],
          instructions: typeof i.instructions === "string" ? i.instructions : "",
          if_unavailable:
            typeof i.if_unavailable === "string" ? i.if_unavailable : "remove",
        }));
    }
  } catch {
    items = [];
  }
  return {
    id: row.id,
    customer_name: row.customerName,
    customer_phone: row.customerPhone,
    address: row.address,
    area: row.area,
    customer_lat: row.customerLat,
    customer_lng: row.customerLng,
    restaurant_id: row.restaurantId,
    restaurant_name: row.restaurantName,
    restaurant_address: "",
    restaurant_maps_url: "",
    restaurant_lat: null,
    restaurant_lng: null,
    items,
    subtotal: row.subtotal,
    delivery_fee: row.deliveryFee,
    total: row.total,
    platform_fee: row.platformFee,
    vat: row.vat,
    discount_amount: row.discountAmount,
    cutlery: row.cutlery === 1,
    note: row.note,
    status: row.status,
    rider_id: row.riderId,
    rider_name: row.riderName,
    rider_accepted_at: row.riderAcceptedAt ? row.riderAcceptedAt.toISOString() : null,
    rider_picked_up_at: row.riderPickedUpAt ? row.riderPickedUpAt.toISOString() : null,
    rider_delivered_at: row.riderDeliveredAt ? row.riderDeliveredAt.toISOString() : null,
    vendor_accepted_at: row.vendorAcceptedAt ? row.vendorAcceptedAt.toISOString() : null,
    vendor_preparing_at: row.vendorPreparingAt ? row.vendorPreparingAt.toISOString() : null,
    vendor_ready_at: row.vendorReadyAt ? row.vendorReadyAt.toISOString() : null,
    payment_method: row.paymentMethod,
    payment_txn_id: row.paymentTxnId,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
    rated,
    // Return fields — purani row mein undefined hon to safe defaults.
    return_state: returnStateOf(row),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return_reason: (row as any).returnReason ?? "",
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return_note: (row as any).returnNote ?? "",
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return_photo_url: (row as any).returnPhotoUrl ?? "",
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return_requested_at: isoOrNull((row as any).returnRequestedAt),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return_proof_at: isoOrNull((row as any).returnProofAt),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return_confirmed_at: isoOrNull((row as any).returnConfirmedAt),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return_confirmed_by: (row as any).returnConfirmedBy ?? "",
  };
}

const orderStatusEnum = z.enum([
  "new",
  "accepted",
  "preparing",
  "ready",
  "on_the_way",
  "delivered",
  "cancelled",
]);

export const Actions = {
  getCatalog: defineAction({
    description:
      "Lists all restaurants with their menu items for the customer ordering view.",
    request: z.object({}),
    response: z.object({
      restaurants: z.array(
        restaurantShape.extend({ items: z.array(menuItemShape) }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rests = await db
        .select()
        .from(schema.restaurants)
        .orderBy(asc(schema.restaurants.id));
      const items = await db
        .select()
        .from(schema.menuItems)
        .orderBy(asc(schema.menuItems.id));
      return {
        restaurants: rests.map((r) => ({
          id: r.id,
          name: r.name,
          area: r.area,
          cuisine: r.cuisine,
          // Vendor login number customer ko nahi dikhana (2026-12-28):
          // phone sirf Owner ko ownerRestaurantPhones se milta hai.
          phone: "",
          address: r.address,
          maps_url: r.mapsUrl,
          delivery_fee: r.deliveryFee,
          min_order: r.minOrder,
          is_open: r.isOpen === 1,
          rating: r.rating,
          review_count: r.reviewCount,
          delivery_time_min: r.deliveryTimeMin,
          delivery_time_max: r.deliveryTimeMax,
          discount_percent: r.discountPercent,
          voucher_code: r.voucherCode,
          photo_url: r.photoUrl ?? "",
          lat: r.lat,
          lng: r.lng,
          items: items
            .filter((i) => i.restaurantId === r.id)
            .map((i) => toMenuItem(i)),
        })),
      };
    },
  }),

  getReviews: defineAction({
    description:
      "Lists a restaurant's customer reviews, newest first, with the average rating and count.",
    request: z.object({ restaurant_id: z.number().int().positive() }),
    response: z.object({
      reviews: z.array(reviewShape),
      average: z.number(),
      count: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.reviews)
        .where(eq(schema.reviews.restaurantId, args.restaurant_id))
        .orderBy(desc(schema.reviews.id));
      const count = rows.length;
      const average =
        count === 0
          ? 0
          : Math.round((rows.reduce((s, r) => s + r.rating, 0) / count) * 10) / 10;
      return {
        reviews: rows.map((r) => ({
          id: r.id,
          restaurant_id: r.restaurantId,
          reviewer_name: r.reviewerName,
          rating: r.rating,
          comment: r.comment,
          created_at: r.createdAt.toISOString(),
        })),
        average,
        count,
      };
    },
  }),

  addReview: defineAction({
    description:
      "A customer leaves a star rating + comment for a restaurant. The restaurant's rating and review count update from all reviews.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      // Rating sirf asal DELIVERED order par (2026-12-28): order_id +
      // wahi mobile number jo order par diya tha. Ek order, ek rating.
      order_id: z.number().int().positive(),
      customer_phone: z.string().trim().min(7).max(20),
      reviewer_name: z.string().trim().max(60).default(""),
      rating: z.number().int().min(1).max(5),
      comment: z.string().trim().max(500).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const restRows = await db
        .select()
        .from(schema.restaurants)
        .where(eq(schema.restaurants.id, args.restaurant_id))
        .limit(1);
      if (!restRows[0]) throw new Error("Restaurant not found.");
      const orderRows = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, args.order_id))
        .limit(1);
      const order = orderRows[0];
      if (
        !order ||
        order.restaurantId !== args.restaurant_id ||
        normalizePhone(order.customerPhone) !== normalizePhone(args.customer_phone)
      ) {
        throw new Error("This order was not found for this mobile number.");
      }
      if (order.status !== "delivered") {
        throw new Error("You can rate the restaurant after your order is delivered.");
      }
      const existing = await db
        .select()
        .from(schema.reviews)
        .where(eq(schema.reviews.orderId, args.order_id))
        .limit(1);
      if (existing[0]) throw new Error("You already rated this order.");
      const inserted = await db
        .insert(schema.reviews)
        .values({
          restaurantId: args.restaurant_id,
          orderId: args.order_id,
          reviewerName: args.reviewer_name || order.customerName,
          rating: args.rating,
          comment: args.comment,
        })
        .returning({ id: schema.reviews.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not save review.");
      // Rating + count dobara compute karo (average, 1 decimal).
      const all = await db
        .select()
        .from(schema.reviews)
        .where(eq(schema.reviews.restaurantId, args.restaurant_id));
      const avg =
        Math.round((all.reduce((s, r) => s + r.rating, 0) / all.length) * 10) / 10;
      await db
        .update(schema.restaurants)
        .set({ rating: avg, reviewCount: all.length })
        .where(eq(schema.restaurants.id, args.restaurant_id));
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  setItemOptions: defineAction({
    description:
      "Sets a menu item's customisation option groups (e.g. Spicy — required radio choices with price changes). Sirf Owner kar sakta hai.",
    request: z.object({
      item_id: z.number().int().positive(),
      options: z.array(itemOptionGroupShape).max(10).default([]),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.menuItems)
        .where(eq(schema.menuItems.id, args.item_id))
        .limit(1);
      if (!rows[0]) throw new Error("Menu item not found.");
      await db
        .update(schema.menuItems)
        .set({ optionsJson: JSON.stringify(args.options) })
        .where(eq(schema.menuItems.id, args.item_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  placeOrder: defineAction({
    description:
      "Places an order from a customer — Cash on Delivery ya Online payment (JazzCash / Easypaisa / SadaPay) — and returns the new order id and total. Item options (customisation) price badhate hain, restaurant deal (% off) auto-apply hota hai, phir Platform Fee + VAT + Delivery Fee lagte hain.",
    request: z.object({
      customer_name: z.string().trim().min(1).max(80),
      customer_phone: z.string().trim().min(7).max(20),
      address: z.string().trim().min(5).max(300),
      area: z.string().trim().max(80).default(""),
      // Customer GPS location (2026-12-03): optional — GPS deny ho ya na
      // mile to order text address se hi ho jata hai, rukta nahi.
      customer_lat: z.number().min(-90).max(90).optional(),
      customer_lng: z.number().min(-180).max(180).optional(),
      restaurant_id: z.number().int().positive(),
      items: z
        .array(
          z.object({
            menu_item_id: z.number().int().positive(),
            qty: z.number().int().min(1).max(50),
            // Foodpanda-style CORE (2026-12-03): customisation — chune hue
            // options, special instructions, aur "item na mile to" pasand.
            options: z
              .array(
                z.object({
                  group: z.string().trim().min(1).max(60),
                  choice: z.string().trim().min(1).max(60),
                }),
              )
              .max(20)
              .default([]),
            instructions: z.string().trim().max(300).default(""),
            if_unavailable: z.enum(["remove", "call", "replace"]).default("remove"),
          }),
        )
        .min(1)
        .max(50),
      note: z.string().trim().max(300).default(""),
      payment_method: z.enum(["cod", "online"]).default("cod"),
      payment_txn_id: z.string().trim().max(100).default(""),
      // Cutlery toggle (cart): false = "No cutlery provided".
      cutlery: z.boolean().default(true),
    }),
    response: z.object({ order_id: z.number(), total: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (args.payment_method === "online" && args.payment_txn_id.length < 3) {
        throw new Error(
          "Enter the transaction ID for online payment — send payment via JazzCash / Easypaisa / SadaPay and enter its ID here.",
        );
      }
      const restRows = await db
        .select()
        .from(schema.restaurants)
        .where(eq(schema.restaurants.id, args.restaurant_id))
        .limit(1);
      const rest = restRows[0];
      if (!rest) throw new Error("Restaurant not found.");
      if (rest.isOpen !== 1) throw new Error("This restaurant is closed right now.");

      const menuRows = await db
        .select()
        .from(schema.menuItems)
        .where(eq(schema.menuItems.restaurantId, args.restaurant_id));
      const byId = new Map(menuRows.map((m) => [m.id, m]));

      const lines: z.infer<typeof orderItemShape>[] = [];
      let originalSubtotal = 0;
      let subtotal = 0;
      for (const want of args.items) {
        const item = byId.get(want.menu_item_id);
        if (!item) throw new Error("Menu item not found.");
        if (item.available !== 1)
          throw new Error(`"${item.name}" abhi available nahi hai.`);
        // Options validate karo (group + choice item ke options mein hon)
        // aur un ki price jodo; required group chhuna zaroori hai.
        const groups = parseItemOptions(item.optionsJson);
        const chosen: { group: string; choice: string; price: number }[] = [];
        for (const g of groups) {
          const pick = want.options.find((o) => o.group === g.group);
          if (!pick) {
            if (g.required)
              throw new Error(
                `"${item.name}" ke liye "${g.group}" must be selected.`,
              );
            continue;
          }
          const choice = g.choices.find((c) => c.name === pick.choice);
          if (!choice)
            throw new Error(
              `"${item.name}" mein "${g.group}" ka "${pick.choice}" option nahi hai.`,
            );
          chosen.push({ group: g.group, choice: choice.name, price: choice.price });
        }
        // Client ne extra groups bheje hon to reject karo (sasti price ka
        // rasta band — server hi qeemat tay karta hai).
        for (const o of want.options) {
          if (!groups.some((g) => g.group === o.group))
            throw new Error(
              `"${item.name}" mein "${o.group}" option group nahi hai.`,
            );
        }
        const unitOriginal =
          item.price + chosen.reduce((s, c) => s + c.price, 0);
        const unit = discountedPrice(unitOriginal, rest.discountPercent);
        lines.push({
          name: item.name,
          price: unit,
          qty: want.qty,
          original_price: unitOriginal,
          options: chosen,
          instructions: want.instructions,
          if_unavailable: want.if_unavailable,
        });
        originalSubtotal += unitOriginal * want.qty;
        subtotal += unit * want.qty;
      }
      if (subtotal < rest.minOrder) {
        throw new Error(
          `Is restaurant ka minimum order Rs ${rest.minOrder} hai.`,
        );
      }
      const discountAmount = originalSubtotal - subtotal;
      const { platformFee, vat, total } = computeOrderFees(
        subtotal,
        rest.deliveryFee,
      );
      const now = new Date();
      // Rider ko foran assign karo taake order Rider app mein bell ke
      // saath nazar aaye. Assign fail ho to order phir bhi place ho —
      // unassigned order riderOrders fallback se dikh jata hai.
      let autoRider: { id: number; name: string } | null = null;
      try {
        autoRider = await pickAutoRider(db, args.area || rest.area || "");
      } catch {
        autoRider = null;
      }
      const inserted = await db
        .insert(schema.orders)
        .values({
          customerName: args.customer_name,
          customerPhone: args.customer_phone,
          address: args.address,
          area: args.area,
          customerLat: args.customer_lat ?? null,
          customerLng: args.customer_lng ?? null,
          restaurantId: rest.id,
          restaurantName: rest.name,
          itemsJson: JSON.stringify(lines),
          subtotal,
          deliveryFee: rest.deliveryFee,
          total,
          platformFee,
          vat,
          discountAmount,
          cutlery: args.cutlery ? 1 : 0,
          note: args.note,
          status: "new",
          riderId: autoRider?.id ?? null,
          riderName: autoRider?.name ?? "",
          paymentMethod: args.payment_method,
          paymentTxnId: args.payment_txn_id,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: schema.orders.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not save order.");
      ctx.invalidateQueries();
      return { order_id: row.id, total };
    },
  }),

  trackOrders: defineAction({
    description:
      "Finds a customer's orders by their phone number so they can track delivery status.",
    request: z.object({ phone: z.string().trim().min(7).max(20) }),
    response: z.object({ orders: z.array(orderShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.customerPhone, args.phone))
        .orderBy(desc(schema.orders.id))
        .limit(20);
      const reviewRows = await db.select().from(schema.reviews);
      const ratedIds = new Set(
        reviewRows.map((r: any) => r.orderId).filter((x: any) => x != null),
      );
      // Return proof photo customer ko kabhi nahi jati (2026-12-29) —
      // wo sirf owner/vendor/rider ke liye hai.
      return {
        orders: rows.map((r: any) => ({
          ...toOrder(r, ratedIds.has(r.id)),
          return_photo_url: "",
        })),
      };
    },
  }),

  registerRider: defineAction({
    description:
      "Registers a new delivery rider; the registration starts as pending until the owner approves it.",
    request: z.object({
      name: z.string().trim().min(2).max(80),
      phone: z.string().trim().min(7).max(20),
      vehicle: z.string().trim().min(1).max(40).default("Bike"),
      area: z.string().trim().max(80).default(""),
    }),
    response: z.object({
      id: z.number(),
      status: z.enum(["pending", "approved", "rejected"]),
      existing: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // Isi number se pehle registration hai to duplicate mat banao —
      // wahi purani registration wapas do taake rider app usay pehchan le.
      const existing = await findRiderByPhone(db, args.phone);
      if (existing) {
        return { id: existing.id, status: existing.status, existing: true };
      }
      const inserted = await db
        .insert(schema.riders)
        .values({
          name: args.name,
          phone: normalizePhone(args.phone),
          vehicle: args.vehicle,
          area: args.area,
          status: "pending",
        })
        .returning({ id: schema.riders.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not save registration.");
      ctx.invalidateQueries();
      return { id: row.id, status: "pending" as const, existing: false };
    },
  }),


  requestRiderOtp: defineAction({
    description:
      "Rider login PIN bhejta hai: SMS gateway set ho to SMS, warna PIN Owner tab below. dikhta hai. 5 minute valid, ghante mein max 3.",
    request: z.object({ phone: z.string().trim().min(7).max(20) }),
    response: z.object({
      ok: z.literal(true),
      sms_sent: z.boolean(),
      expires_in_seconds: z.number(),
      has_password: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rider = await findRiderByPhone(db, args.phone);
      if (!rider)
        throw new Error(
          "No rider registration found for this number. Register first using the Become a Rider form below.",
        );
      const since = Date.now() - 60 * 60 * 1000;
      const recent = await db
        .select()
        .from(schema.riderOtps)
        .where(eq(schema.riderOtps.riderId, rider.id));
      if (recent.filter((o: any) => o.createdAt.getTime() > since).length >= OTP_MAX_PER_HOUR)
        throw new Error("Too many PIN requests. Try again after 1 hour.");
      // Purane unused PIN band karo — sirf naya chale ga.
      await db
        .update(schema.riderOtps)
        .set({ used: 1 })
        .where(and(eq(schema.riderOtps.riderId, rider.id), eq(schema.riderOtps.used, 0)));
      const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] as number) % 900000);
      await db.insert(schema.riderOtps).values({
        riderId: rider.id,
        codeHash: await sha256(`${rider.id}:${code}`),
        attempts: 0,
        used: 0,
        expiresAt: new Date(Date.now() + OTP_TTL_MS),
      });
      const smsSent = await sendSms(
        normalizePhone(rider.phone),
        `Speedy Bites Rider login PIN: ${code} (5 minute valid hai)`,
      );
      if (!smsSent) {
        pendingOtpPlain.set(rider.id, {
          code,
          phone: rider.phone,
          name: rider.name,
          expiresAt: Date.now() + OTP_TTL_MS,
        });
      } else {
        pendingOtpPlain.delete(rider.id);
      }
      ctx.invalidateQueries();
      return {
        ok: true as const,
        sms_sent: smsSent,
        expires_in_seconds: OTP_TTL_MS / 1000,
        has_password: Boolean(rider.passwordHash),
      };
    },
  }),

  verifyRiderOtpSetPassword: defineAction({
    description:
      "PIN check karke rider ka apna password lagata hai aur login kar deta hai. Forgot password bhi isi se hota hai.",
    request: z.object({
      phone: z.string().trim().min(7).max(20),
      code: z.string().trim().min(6).max(6),
      password: z.string().min(6).max(72),
    }),
    response: z.object({ token: z.string(), rider: riderShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rider = await findRiderByPhone(db, args.phone);
      if (!rider) throw new Error("No rider registration found for this number.");
      const rows = await db
        .select()
        .from(schema.riderOtps)
        .where(and(eq(schema.riderOtps.riderId, rider.id), eq(schema.riderOtps.used, 0)))
        .orderBy(desc(schema.riderOtps.id))
        .limit(1);
      const otp = rows[0];
      if (!otp) throw new Error("PIN not found. Tap the Send PIN button first.");
      if (otp.expiresAt.getTime() < Date.now()) {
        pendingOtpPlain.delete(rider.id);
        throw new Error("PIN expired. Request a new PIN.");
      }
      if (otp.attempts >= 5) throw new Error("Too many wrong PIN attempts. Request a new PIN.");
      if (otp.codeHash !== (await sha256(`${rider.id}:${args.code}`))) {
        await db
          .update(schema.riderOtps)
          .set({ attempts: otp.attempts + 1 })
          .where(eq(schema.riderOtps.id, otp.id));
        throw new Error("Wrong PIN. Check and enter again.");
      }
      await db.update(schema.riderOtps).set({ used: 1 }).where(eq(schema.riderOtps.id, otp.id));
      pendingOtpPlain.delete(rider.id);
      await db
        .update(schema.riders)
        .set({ passwordHash: await hashPassword(args.password) })
        .where(eq(schema.riders.id, rider.id));
      // Password badla to purani sessions band.
      await db.delete(schema.riderSessions).where(eq(schema.riderSessions.riderId, rider.id));
      const token = await issueRiderSession(db, rider.id);
      const fresh = await findRiderByPhone(db, args.phone);
      ctx.invalidateQueries();
      return { token, rider: await toRider(db, fresh) };
    },
  }),

  riderLogin: defineAction({
    description: "Rider mobile number + apne password se login karta hai.",
    request: z.object({
      phone: z.string().trim().min(7).max(20),
      password: z.string().min(1).max(72),
    }),
    response: z.object({ token: z.string(), rider: riderShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rider = await findRiderByPhone(db, args.phone);
      if (!rider) throw new Error("No rider registration found for this number.");
      if (!rider.passwordHash)
        throw new Error("No password set yet. Use the PIN option to set your password.");
      if (!(await verifyPassword(args.password, rider.passwordHash)))
        throw new Error("Wrong password. Try again or set a new password with PIN.");
      const token = await issueRiderSession(db, rider.id);
      const fresh = await findRiderByPhone(db, args.phone);
      ctx.invalidateQueries();
      return { token, rider: await toRider(db, fresh) };
    },
  }),

  riderSession: defineAction({
    description: "Saved login token se rider ki pehchan check karta hai.",
    request: z.object({ token: z.string().min(10).max(200) }),
    response: z.object({ rider: riderShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.riderSessions)
        .where(eq(schema.riderSessions.tokenHash, await sha256(args.token)))
        .limit(1);
      const sess = rows[0];
      if (!sess || sess.expiresAt.getTime() < Date.now())
        throw new Error("Session expired. Please log in again.");
      const riders = await db
        .select()
        .from(schema.riders)
        .where(eq(schema.riders.id, sess.riderId))
        .limit(1);
      if (!riders[0]) throw new Error("Rider not found.");
      return { rider: await toRider(db, riders[0]) };
    },
  }),

  riderLogout: defineAction({
    description: "Rider logout — session band.",
    request: z.object({ token: z.string().min(10).max(200) }),
    response: okResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.riderSessions)
        .where(eq(schema.riderSessions.tokenHash, await sha256(args.token)));
      return { ok: true as const };
    },
  }),

  ownerRiderLogins: defineAction({
    description:
      "Owner ke liye: pending rider login PIN codes (sirf jab SMS gateway set nahi) taake owner rider ko PIN bata sake.",
    request: z.object({}),
    response: z.object({
      sms_configured: z.boolean(),
      pending: z.array(
        z.object({
          rider_id: z.number(),
          name: z.string(),
          phone: z.string(),
          code: z.string(),
          expires_at: z.string(),
        }),
      ),
    }),
    async handler() {
      const now = Date.now();
      const pending = [...pendingOtpPlain.entries()]
        .filter(([, v]) => v.expiresAt > now)
        .map(([rider_id, v]) => ({
          rider_id,
          name: v.name,
          phone: v.phone,
          code: v.code,
          expires_at: new Date(v.expiresAt).toISOString(),
        }));
      return { sms_configured: smsConfigured(), pending };
    },
  }),

  resetRiderPassword: defineAction({
    description: "Owner rider ka password reset karta hai — rider PIN se naya password lagaye ga.",
    request: z.object({ rider_id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.riders)
        .set({ passwordHash: "" })
        .where(eq(schema.riders.id, args.rider_id));
      await db.delete(schema.riderSessions).where(eq(schema.riderSessions.riderId, args.rider_id));
      await db
        .update(schema.riderOtps)
        .set({ used: 1 })
        .where(eq(schema.riderOtps.riderId, args.rider_id));
      pendingOtpPlain.delete(args.rider_id);
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  listRiders: defineAction({
    description: "Lists all rider registrations with their approval status, pending cash, earnings and cash-limit block.",
    request: z.object({}),
    response: z.object({ riders: z.array(riderShape) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.riders)
        .orderBy(desc(schema.riders.id));
      const riders: z.infer<typeof riderShape>[] = [];
      for (const r of rows) riders.push(await toRider(db, r));
      return { riders };
    },
  }),

  setRiderStatus: defineAction({
    description: "Approves or rejects a rider registration.",
    request: z.object({
      rider_id: z.number().int().positive(),
      status: z.enum(["approved", "rejected", "pending"]),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.riders)
        .set({ status: args.status })
        .where(eq(schema.riders.id, args.rider_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listOrders: defineAction({
    description:
      "Lists orders for the owner dashboard, newest first, with status counts.",
    request: z.object({ limit: z.number().int().positive().max(200).default(100) }),
    response: z.object({
      orders: z.array(orderShape),
      counts: z.object({
        new: z.number(),
        active: z.number(),
        delivered: z.number(),
        cancelled: z.number(),
        revenue_today: z.number(),
      }),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.orders)
        .orderBy(desc(schema.orders.id))
        .limit(args.limit);
      const all = await db.select().from(schema.orders);
      const startOfDay = karachiStartOfDay();
      const counts = {
        new: all.filter((o) => o.status === "new").length,
        active: all.filter((o) =>
          ["accepted", "preparing", "on_the_way"].includes(o.status),
        ).length,
        delivered: all.filter((o) => o.status === "delivered").length,
        cancelled: all.filter((o) => o.status === "cancelled").length,
        // Owner ki asal bachat aaj: delivery − rider pay + platform
        // fee + commission (70 + commission/order). VAT amanat hai,
        // is mein nahi. Pehle yahan total ka sum tha jo ghalat tha.
        revenue_today: all
          .filter(
            (o) => o.status === "delivered" && deliveredAtOf(o) >= startOfDay,
          )
          .reduce(
            (sum, o) =>
              sum + o.deliveryFee - riderPayOf(o) + o.platformFee + commissionOf(o),
            0,
          ),
      };
      return { orders: rows.map((r) => toOrder(r)), counts };
    },
  }),

  setOrderStatus: defineAction({
    description: "Moves an order to a new status (accept, prepare, dispatch, deliver, cancel).",
    request: z.object({
      order_id: z.number().int().positive(),
      status: orderStatusEnum,
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const now = new Date();
      const curRows = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, args.order_id))
        .limit(1);
      const cur = curRows[0];
      // Owner cancel (2026-12-29): raste mein tha + rider assigned tha
      // to khana wapas aayega (return flow, reason owner_cancelled);
      // warna plain cancel. Delivered order cancel nahi hota.
      if (args.status === "cancelled" && cur) {
        await cancelOrderWithReturn(db, cur, "owner_cancelled");
        ctx.invalidateQueries();
        return { ok: true };
      }
      // Delivered par payment snapshot fix (vendor net/commission/
      // rider pay) — ledger ka hisaab yahin se banta hai.
      let snapshot = {};
      if (args.status === "delivered" && cur) {
        snapshot = await deliverySnapshot(db, cur);
      }
      await db
        .update(schema.orders)
        .set({
          status: args.status,
          updatedAt: now,
          ...snapshot,
          // Owner haath se dispatch/deliver kare to bhi waqt record ho,
          // taake Owner card par pickup/delivered time saaf dikhe.
          ...(args.status === "on_the_way" ? { riderPickedUpAt: now } : {}),
          ...(args.status === "delivered" ? { riderDeliveredAt: now } : {}),
        })
        .where(eq(schema.orders.id, args.order_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  assignRider: defineAction({
    description: "Assigns an approved rider to an order.",
    request: z.object({
      order_id: z.number().int().positive(),
      rider_id: z.number().int().positive(),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const riderRows = await db
        .select()
        .from(schema.riders)
        .where(eq(schema.riders.id, args.rider_id))
        .limit(1);
      const rider = riderRows[0];
      if (!rider) throw new Error("Rider not found.");
      if (rider.status !== "approved")
        throw new Error("Only an approved rider can be assigned an order.");
      // Part 2 — cash limit: pending cash Rs 5000 hote hi naye orders band.
      const money = await riderMoney(db, rider.id);
      if (money.blocked)
        throw new Error(
          `Is rider ka cash Rs ${money.pendingCash} ho gaya hai (limit Rs ${RIDER_CASH_LIMIT}) — pehle settlement karein, phir order dein.`,
        );
      const curRows = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, args.order_id))
        .limit(1);
      const cur = curRows[0];
      await db
        .update(schema.orders)
        .set({
          riderId: rider.id,
          riderName: rider.name,
          updatedAt: new Date(),
          // Naya rider = accept dobara chahiye; Owner ko "Waiting for
          // rider to accept" dikhe ga jab tak wo Accept na dabaye.
          ...(cur && cur.riderId !== rider.id && !cur.riderPickedUpAt
            ? { riderAcceptedAt: null }
            : {}),
        })
        .where(eq(schema.orders.id, args.order_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  riderDashboard: defineAction({
    description:
      "Rider apna hisaab dekhta hai — pending cash, delivered orders, kamai (Rs 100/order), cash-limit block aur settlement history. Payment number bhi batata hai.",
    request: z.object({ phone: z.string().trim().min(7).max(20) }),
    response: z.object({
      rider: riderShape,
      pending_cash: z.number(),
      delivered_count: z.number(),
      earnings: z.number(),
      earning_pending: z.number().default(0),
      earning_paid: z.number().default(0),
      payments_received: z.array(paymentShape).default([]),
      blocked: z.boolean(),
      cash_limit: z.number(),
      pay_per_order: z.number(),
      payment_number: z.string(),
      payment_methods: z.array(
        z.object({ key: z.string(), label: z.string() }),
      ),
      settlements: z.array(settlementShape),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rider = await findRiderByPhone(db, args.phone);
      if (!rider)
        throw new Error(
          "No rider registration found for this number. Register first from the Become a Rider tab.",
        );
      const money = await riderMoney(db, rider.id);
      const settles = await db
        .select()
        .from(schema.settlements)
        .where(eq(schema.settlements.riderId, rider.id))
        .orderBy(desc(schema.settlements.id))
        .limit(20);
      const received = await db
        .select()
        .from(schema.payments)
        .where(eq(schema.payments.riderId, rider.id))
        .orderBy(desc(schema.payments.id))
        .limit(20);
      return {
        rider: await toRider(db, rider),
        pending_cash: money.pendingCash,
        delivered_count: money.deliveredCount,
        earnings: money.earnings,
        earning_pending: money.earningPending,
        earning_paid: money.earningPaid,
        payments_received: received.map(toPayment),
        blocked: money.blocked,
        cash_limit: RIDER_CASH_LIMIT,
        pay_per_order: RIDER_PAY_PER_ORDER,
        payment_number: PAYMENT_NUMBER,
        payment_methods: Object.entries(PAYMENT_METHOD_LABELS).map(
          ([key, label]) => ({ key, label }),
        ),
        settlements: settles.map(toSettlement),
      };
    },
  }),

  // Restaurant location (user order 2026-12-03): rider ko us ke assigned
  // orders restaurant ka exact address + Google Maps link ke saath milte
  // hain, taake wo restaurant tak rasta dekh sake.
  riderOrders: defineAction({
    description:
      "Rider ko us ke assigned orders dikhata hai — har order you get restaurant ka naam, exact address aur Google Maps link ke saath.",
    request: z.object({ phone: z.string().trim().min(7).max(20) }),
    response: z.object({ orders: z.array(orderShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rider = await findRiderByPhone(db, args.phone);
      if (!rider)
        throw new Error(
          "No rider registration found for this number. Register first from the Become a Rider tab.",
        );
      const mineRecent = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.riderId, rider.id))
        .orderBy(desc(schema.orders.id))
        .limit(100);
      // Return walay orders (2026-12-29) rider ko lazmi dikhte rahen —
      // status 'cancelled' hai is liye purane orders ki bheer mein dab
      // sakte hain; alag se utha kar sab se pehle rakho.
      const mineReturning = await db
        .select()
        .from(schema.orders)
        .where(
          and(
            eq(schema.orders.riderId, rider.id),
            eq(schema.orders.returnState, "returning"),
          ),
        )
        .orderBy(desc(schema.orders.id));
      const mineProof = await db
        .select()
        .from(schema.orders)
        .where(
          and(
            eq(schema.orders.riderId, rider.id),
            eq(schema.orders.returnState, "proof_uploaded"),
          ),
        )
        .orderBy(desc(schema.orders.id));
      const mineById = new Map(
        [...mineReturning, ...mineProof, ...mineRecent].map((o: any) => [o.id, o]),
      );
      const mine = [...mineById.values()];
      // Fallback: jo active order kisi rider ko assign nahi (order ke
      // waqt koi approved rider nahi tha / blocked tha), wo har approved
      // rider ko dikhao taake bell baje aur order phanse nahi. Ready
      // honay par "Picked up" dabane wala rider use claim kar leta hai
      // (riderSetOrderStatus).
      let unassigned: typeof mine = [];
      if (rider.status === "approved" && (rider as { isOnline?: number }).isOnline !== 0) {
        const all = await db
          .select()
          .from(schema.orders)
          .orderBy(desc(schema.orders.id))
          .limit(50);
        unassigned = all.filter(
          (o) =>
            o.riderId === null &&
            ["new", "accepted", "preparing", "ready"].includes(o.status),
        );
      }
      const seen = new Set(mine.map((o: any) => o.id));
      // Sorting: return pending (returning/proof_uploaded) sab se
      // pehle, phir baqi newest first — limit 20 mein return dabay na.
      const returnRank = (o: any) =>
        ["returning", "proof_uploaded"].includes(returnStateOf(o)) ? 0 : 1;
      const ords = [
        ...mine.filter((o: any) => returnRank(o) === 0),
        ...unassigned.filter((o: any) => !seen.has(o.id)),
        ...mine.filter((o: any) => returnRank(o) === 1),
      ]
        .sort((a: any, b: any) => returnRank(a) - returnRank(b) || b.id - a.id)
        .slice(0, 20);
      const rests = await db.select().from(schema.restaurants);
      const byId = new Map(rests.map((r) => [r.id, r]));
      return {
        orders: ords.map((o) => {
          const rest = byId.get(o.restaurantId);
          return {
            ...toOrder(o),
            restaurant_address: rest?.address ?? "",
            restaurant_maps_url: rest?.mapsUrl ?? "",
            restaurant_lat: rest?.lat ?? null,
            restaurant_lng: rest?.lng ?? null,
          };
        }),
      };
    },
  }),

  setRiderOnline: defineAction({
    description:
      "Rider Online/Offline pill (2026-12-29 map wali Rider app). Offline rider ko naya order auto-assign nahi hota aur unassigned orders bhi nahi dikhte; pehle se assigned order waisa hi rehta hai.",
    request: z.object({
      phone: z.string().trim().min(7).max(20),
      online: z.boolean(),
    }),
    response: z.object({ ok: z.boolean(), is_online: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rider = await findRiderByPhone(db, args.phone);
      if (!rider) throw new Error("No rider registration found for this number.");
      await db
        .update(schema.riders)
        .set({ isOnline: args.online ? 1 : 0 })
        .where(eq(schema.riders.id, rider.id));
      ctx.invalidateQueries();
      return { ok: true, is_online: args.online };
    },
  }),

  riderAcceptOrder: defineAction({
    description:
      "Rider direct aaye hue order ko Accept karta hai — Owner tab mein 'Rider accepted' waqt ke saath dikhta hai. Unassigned order accept karne wala rider use claim kar leta hai.",
    request: z.object({
      phone: z.string().trim().min(7).max(20),
      order_id: z.number().int().positive(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      const rider = await findRiderByPhone(db, args.phone);
      if (!rider) throw new Error("No rider registration found for this number.");
      if (rider.status !== "approved")
        throw new Error("Only an approved rider can accept an order.");
      const rows = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, args.order_id))
        .limit(1);
      const order = rows[0];
      if (!order) throw new Error("Order not found.");
      if (order.riderId !== null && order.riderId !== rider.id)
        throw new Error("This order is assigned to another rider.");
      if (!["new", "accepted", "preparing", "ready"].includes(order.status))
        throw new Error("This order can no longer be accepted.");
      const now = new Date();
      await db
        .update(schema.orders)
        .set({
          riderId: rider.id,
          riderName: rider.name,
          // Dobara Accept dabaye to pehla waqt hi rahe.
          riderAcceptedAt: order.riderAcceptedAt ?? now,
          updatedAt: now,
        })
        .where(eq(schema.orders.id, args.order_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  riderSetOrderStatus: defineAction({
    description:
      "Rider apne assigned order ka status ek tap se badalta hai — order utha liya (on_the_way) ya pohanch gaya (delivered). Sirf wahi rider jis ko order assign hai.",
    request: z.object({
      phone: z.string().trim().min(7).max(20),
      order_id: z.number().int().positive(),
      status: z.enum(["on_the_way", "delivered"]),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      const rider = await findRiderByPhone(db, args.phone);
      if (!rider) throw new Error("No rider registration found for this number.");
      if (rider.status !== "approved")
        throw new Error("Only an approved rider can change order status.");
      const rows = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, args.order_id))
        .limit(1);
      const order = rows[0];
      if (!order) throw new Error("Order not found.");
      // Unassigned ready order ko pickup karne wala approved rider claim
      // kar leta hai; kisi aur ke assigned order ko haath nahi lag sakta.
      const claiming =
        order.riderId === null && args.status === "on_the_way";
      if (order.riderId !== rider.id && !claiming)
        throw new Error("This order is not assigned to you.");
      if (args.status === "on_the_way" && order.status !== "ready")
        throw new Error(
          "Order is not ready yet — wait for the restaurant to prepare it.",
        );
      if (args.status === "delivered" && order.status !== "on_the_way")
        throw new Error("Tap 'Picked up' first, then mark delivered.");
      const now = new Date();
      const snapshot =
        args.status === "delivered"
          ? await deliverySnapshot(db, order)
          : {};
      await db
        .update(schema.orders)
        .set({
          status: args.status,
          updatedAt: now,
          ...snapshot,
          ...(claiming ? { riderId: rider.id, riderName: rider.name } : {}),
          // Pickup/delivered ka waqt Owner tab ke liye record karo.
          // Bina Accept dabaye pickup ho jaye to accept bhi usi waqt
          // record ho jata hai (order qabool karke hi uthaya hai).
          ...(args.status === "on_the_way"
            ? {
                riderPickedUpAt: now,
                ...(order.riderAcceptedAt ? {} : { riderAcceptedAt: now }),
              }
            : {}),
          ...(args.status === "delivered" ? { riderDeliveredAt: now } : {}),
        })
        .where(eq(schema.orders.id, args.order_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // ---- Return-to-vendor (2026-12-29) ----
  // Customer ne order na liya to rider khana restaurant wapas le jata
  // hai: report -> photo proof -> vendor/owner confirm. Order status
  // 'cancelled' ho jata hai, is liye earning/vendor payable/pending
  // cash/revenue mein kabhi nahi aata (wo sab sirf delivered par hain).
  riderReportReturn: defineAction({
    description:
      "Rider batata hai ke customer ne order nahi liya — order cancel ho jata hai aur khana restaurant wapas le jana hai (return flow shuru). Sirf assigned approved rider, sirf on_the_way order par.",
    request: z.object({
      phone: z.string().trim().min(7).max(20),
      order_id: z.number().int().positive(),
      reason: z.enum([
        "customer_refused",
        "customer_not_available",
        "wrong_address",
        "other",
      ]),
      note: z.string().trim().max(300).default(""),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const rider = await findRiderByPhone(db, args.phone);
      if (!rider) throw new Error("No rider registration found for this number.");
      if (rider.status !== "approved")
        throw new Error("Only an approved rider can report a return.");
      const rows = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, args.order_id))
        .limit(1);
      const order = rows[0];
      if (!order) throw new Error("Order not found.");
      if (order.riderId !== rider.id)
        throw new Error("This order is not assigned to you.");
      if (order.status !== "on_the_way")
        throw new Error(
          "Return can only be reported while the order is on the way.",
        );
      const now = new Date();
      await db
        .update(schema.orders)
        .set({
          status: "cancelled",
          returnState: "returning",
          returnReason: args.reason,
          returnNote: args.note,
          returnPhotoUrl: "",
          returnRequestedAt: now,
          returnProofAt: null,
          returnConfirmedAt: null,
          returnConfirmedBy: "",
          updatedAt: now,
        })
        .where(eq(schema.orders.id, args.order_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  riderUploadReturnProof: defineAction({
    description:
      "Rider khana restaurant wapas pohanchane ki photo proof bhejta hai. Sirf assigned rider, sirf jab return_state 'returning' ho.",
    request: z.object({
      phone: z.string().trim().min(7).max(20),
      order_id: z.number().int().positive(),
      photo_url: z.string().default(""),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const rider = await findRiderByPhone(db, args.phone);
      if (!rider) throw new Error("No rider registration found for this number.");
      if (rider.status !== "approved")
        throw new Error("Only an approved rider can upload return proof.");
      const rows = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, args.order_id))
        .limit(1);
      const order = rows[0];
      if (!order) throw new Error("Order not found.");
      if (order.riderId !== rider.id)
        throw new Error("This order is not assigned to you.");
      if (returnStateOf(order) !== "returning")
        throw new Error("This order is not waiting for return proof.");
      if (!args.photo_url)
        throw new Error("Please take a photo of the returned food first.");
      const now = new Date();
      await db
        .update(schema.orders)
        .set({
          returnState: "proof_uploaded",
          returnPhotoUrl: validatePhotoUrl(args.photo_url),
          returnProofAt: now,
          updatedAt: now,
        })
        .where(eq(schema.orders.id, args.order_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  vendorConfirmReturn: defineAction({
    description:
      "Vendor confirm karta hai ke khana wapas mil gaya (rider ki photo proof dekh kar). Sirf apne restaurant ke order par, sirf proof_uploaded halat mein.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      pin: z.string().trim().max(10).default(""),
      token: z.string().trim().max(200).default(""),
      order_id: z.number().int().positive(),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await requireVendor(db, args.restaurant_id, args.pin, args.token);
      const rows = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, args.order_id))
        .limit(1);
      const order = rows[0];
      if (!order) throw new Error("Order not found.");
      if (order.restaurantId !== args.restaurant_id)
        throw new Error("This order does not belong to your restaurant.");
      if (returnStateOf(order) !== "proof_uploaded")
        throw new Error("Return proof has not been uploaded for this order yet.");
      const now = new Date();
      await db
        .update(schema.orders)
        .set({
          returnState: "confirmed",
          returnConfirmedAt: now,
          returnConfirmedBy: "vendor",
          updatedAt: now,
        })
        .where(eq(schema.orders.id, args.order_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  ownerConfirmReturn: defineAction({
    description:
      "Owner confirm karta hai ke khana restaurant wapas pohanch gaya (vendor confirm na kare to). Sirf Owner, sirf proof_uploaded halat mein.",
    request: z.object({
      order_id: z.number().int().positive(),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, args.order_id))
        .limit(1);
      const order = rows[0];
      if (!order) throw new Error("Order not found.");
      if (returnStateOf(order) !== "proof_uploaded")
        throw new Error("Return proof has not been uploaded for this order yet.");
      const now = new Date();
      await db
        .update(schema.orders)
        .set({
          returnState: "confirmed",
          returnConfirmedAt: now,
          returnConfirmedBy: "owner",
          updatedAt: now,
        })
        .where(eq(schema.orders.id, args.order_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // ---- Dispatch requests (2026-12-29) ----
  // Rider raste mein masla ho to Owner ko request; Owner faisla kare:
  // cancel (khana wapas, return flow) ya delivery jaari. Cancelled/
  // return order earning mein kabhi nahi aata (sirf delivered par hai).
  riderDispatchRequest: defineAction({
    description:
      "Rider Owner ko dispatch request bhejta hai (customer ka phone band, jawab nahi, address na mile, cancel ki darkhwast). Sirf assigned rider, active order par. Ek order par open request pehle se ho to wahi update ho jati hai.",
    request: z.object({
      phone: z.string().trim().min(7).max(20),
      order_id: z.number().int().positive(),
      reason: z.enum([
        "customer_phone_off",
        "customer_not_answering",
        "address_not_found",
        "cancel_order",
        "other",
      ]),
      note: z.string().trim().max(300).default(""),
    }),
    response: z.object({ ok: z.literal(true), request_id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rider = await findRiderByPhone(db, args.phone);
      if (!rider) throw new Error("No rider registration found for this number.");
      if (rider.status !== "approved")
        throw new Error("Only an approved rider can send a dispatch request.");
      const rows = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, args.order_id))
        .limit(1);
      const order = rows[0];
      if (!order) throw new Error("Order not found.");
      if (order.riderId !== rider.id)
        throw new Error("This order is not assigned to you.");
      if (
        !["new", "accepted", "preparing", "ready", "on_the_way"].includes(
          order.status,
        )
      )
        throw new Error("Dispatch request can only be sent for an active order.");
      const existing = await db
        .select()
        .from(schema.dispatchRequests)
        .where(
          and(
            eq(schema.dispatchRequests.orderId, args.order_id),
            eq(schema.dispatchRequests.status, "open"),
          ),
        )
        .orderBy(desc(schema.dispatchRequests.id))
        .limit(1);
      if (existing[0]) {
        await db
          .update(schema.dispatchRequests)
          .set({
            riderId: rider.id,
            riderName: rider.name,
            reason: args.reason,
            note: args.note,
          })
          .where(eq(schema.dispatchRequests.id, existing[0].id));
        ctx.invalidateQueries();
        return { ok: true as const, request_id: existing[0].id };
      }
      const inserted = await db
        .insert(schema.dispatchRequests)
        .values({
          orderId: order.id,
          riderId: rider.id,
          riderName: rider.name,
          restaurantId: order.restaurantId,
          reason: args.reason,
          note: args.note,
          status: "open",
          ownerReply: "",
        })
        .returning({ id: schema.dispatchRequests.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not save dispatch request.");
      ctx.invalidateQueries();
      return { ok: true as const, request_id: row.id };
    },
  }),

  ownerDispatchRequests: defineAction({
    description:
      "Owner ko dispatch requests ki list deta hai, newest first — restaurant/customer/order ki tafseel ke saath (bell/badge isi se banta hai). Sirf Owner.",
    request: z.object({
      limit: z.number().int().positive().max(200).default(100),
    }),
    response: z.object({ requests: z.array(dispatchRequestShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.dispatchRequests)
        .orderBy(desc(schema.dispatchRequests.id))
        .limit(args.limit);
      const orders = await db.select().from(schema.orders);
      const byId = new Map(orders.map((o: any) => [o.id, o]));
      return {
        requests: rows.map((r: any) => toDispatch(r, byId.get(r.orderId))),
      };
    },
  }),

  ownerDispatchResolve: defineAction({
    description:
      "Owner dispatch request ka faisla karta hai: cancel_order (raste mein ho to khana wapas — return flow; pickup se pehle plain cancel) ya continue_delivery (order waisa hi). Sirf Owner. Delivered order cancel nahi hota.",
    request: z.object({
      request_id: z.number().int().positive(),
      decision: z.enum(["cancel_order", "continue_delivery"]),
      reply: z.string().trim().max(500).default(""),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.dispatchRequests)
        .where(eq(schema.dispatchRequests.id, args.request_id))
        .limit(1);
      const req = rows[0];
      if (!req) throw new Error("Dispatch request not found.");
      if (req.status !== "open")
        throw new Error("This dispatch request is already resolved.");
      if (args.decision === "cancel_order") {
        const orderRows = await db
          .select()
          .from(schema.orders)
          .where(eq(schema.orders.id, req.orderId))
          .limit(1);
        const order = orderRows[0];
        // Delivered par cancelOrderWithReturn error deta hai aur
        // request open rehti hai (Owner continue_delivery kar sakta hai).
        if (order && order.status !== "cancelled") {
          await cancelOrderWithReturn(db, order, "owner_cancelled");
        } else if (order && order.status === "delivered") {
          throw new Error("A delivered order cannot be cancelled or returned.");
        }
      }
      await db
        .update(schema.dispatchRequests)
        .set({
          status:
            args.decision === "cancel_order"
              ? "cancelled_order"
              : "continue_delivery",
          ownerReply: args.reply,
          resolvedAt: new Date(),
        })
        .where(eq(schema.dispatchRequests.id, args.request_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  riderDispatchStatus: defineAction({
    description:
      "Rider apni dispatch requests dekhta hai — Owner ka faisla aur jawab isi se dikhta hai. order_id dein to sirf us order ki.",
    request: z.object({
      phone: z.string().trim().min(7).max(20),
      order_id: z.number().int().positive().optional(),
    }),
    response: z.object({ requests: z.array(dispatchRequestShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rider = await findRiderByPhone(db, args.phone);
      if (!rider) throw new Error("No rider registration found for this number.");
      const rows = args.order_id
        ? await db
            .select()
            .from(schema.dispatchRequests)
            .where(
              and(
                eq(schema.dispatchRequests.riderId, rider.id),
                eq(schema.dispatchRequests.orderId, args.order_id),
              ),
            )
            .orderBy(desc(schema.dispatchRequests.id))
            .limit(20)
        : await db
            .select()
            .from(schema.dispatchRequests)
            .where(eq(schema.dispatchRequests.riderId, rider.id))
            .orderBy(desc(schema.dispatchRequests.id))
            .limit(20);
      const orders = await db.select().from(schema.orders);
      const byId = new Map(orders.map((o: any) => [o.id, o]));
      return {
        requests: rows.map((r: any) => toDispatch(r, byId.get(r.orderId))),
      };
    },
  }),

  submitSettlement: defineAction({
    description:
      "Rider online payment bhej kar us ki transaction ID darj karta hai — JazzCash / Easypaisa / SadaPay. Owner confirm kare ga.",
    request: z.object({
      rider_id: z.number().int().positive(),
      method: z.enum(["jazzcash", "easypaisa", "sadapay"]),
      txn_id: z.string().trim().min(3).max(100),
      amount: z.number().int().positive(),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.riders)
        .where(eq(schema.riders.id, args.rider_id))
        .limit(1);
      const rider = rows[0];
      if (!rider) throw new Error("Rider not found.");
      if (rider.status !== "approved")
        throw new Error("Only an approved rider can send a settlement.");
      const money = await riderMoney(db, rider.id);
      if (args.amount > money.pendingCash)
        throw new Error(
          `Amount pending cash (Rs ${money.pendingCash}) se zyada nahi ho sakti.`,
        );
      const inserted = await db
        .insert(schema.settlements)
        .values({
          riderId: rider.id,
          riderName: rider.name,
          method: args.method,
          txnId: args.txn_id,
          amount: args.amount,
          status: "pending",
        })
        .returning({ id: schema.settlements.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not save settlement.");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  listSettlements: defineAction({
    description:
      "Owner ke liye settlement requests ki list — pending pehle, phir confirmed.",
    request: z.object({
      status: z.enum(["pending", "confirmed"]).optional(),
    }),
    response: z.object({ settlements: z.array(settlementShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = args.status
        ? await db
            .select()
            .from(schema.settlements)
            .where(eq(schema.settlements.status, args.status))
            .orderBy(desc(schema.settlements.id))
            .limit(100)
        : await db
            .select()
            .from(schema.settlements)
            .orderBy(desc(schema.settlements.id))
            .limit(100);
      return { settlements: rows.map(toSettlement) };
    },
  }),

  confirmSettlement: defineAction({
    description:
      "Owner settlement confirm karta hai — rider ka pending cash utni amount se kam ho jata hai aur rider dobara orders le sakta hai.",
    request: z.object({
      settlement_id: z.number().int().positive(),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.settlements)
        .where(eq(schema.settlements.id, args.settlement_id))
        .limit(1);
      const s = rows[0];
      if (!s) throw new Error("Settlement not found.");
      if (s.status === "confirmed")
        throw new Error("This settlement is already confirmed.");
      await db
        .update(schema.settlements)
        .set({ status: "confirmed", confirmedAt: new Date() })
        .where(eq(schema.settlements.id, args.settlement_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addRestaurant: defineAction({
    description: "Adds a restaurant the owner serves.",
    request: z.object({
      name: z.string().trim().min(1).max(100),
      area: z.string().trim().max(80).default(""),
      cuisine: z.string().trim().max(80).default(""),
      // Restaurant location (2026-12-03): dono optional — purane flow
      // (bina address) bhi chalta rahe.
      address: z.string().trim().max(300).default(""),
      maps_url: z.string().trim().max(500).default(""),
      // Vendor app: vendor mobile + PIN LAZMI (2026-12-28) — bina in ke
      // vendor login nahi kar sakta aur order us tak nahi pohanchta.
      // Har vendor ka number alag hona chahiye (duplicate neeche reject).
      phone: z.string().trim().min(7).max(20),
      vendor_pin: z.string().trim().min(4).max(10),
      delivery_fee: z.number().int().min(0).max(10000).default(150),
      min_order: z.number().int().min(0).max(100000).default(0),
      // Foodpanda-style CORE (2026-12-03): delivery time window, deal
      // (% off, auto-applied) + voucher code, aur optional GPS coords
      // (Distance sort). Rating/review_count reviews se bante hain —
      // addRestaurant se set nahi hote.
      delivery_time_min: z.number().int().min(1).max(300).default(30),
      delivery_time_max: z.number().int().min(1).max(300).default(45),
      discount_percent: z.number().int().min(0).max(50).default(0),
      voucher_code: z.string().trim().max(30).default(""),
      // Menu food photos (2026-12-27): optional banner photo data URL.
      photo_url: z.string().default(""),
      lat: z.number().min(-90).max(90).optional(),
      lng: z.number().min(-180).max(180).optional(),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (
        args.maps_url &&
        !/^https?:\/\//i.test(args.maps_url)
      ) {
        throw new Error(
          "Google Maps link is not valid — it must start with http:// or https://.",
        );
      }
      if (!args.phone.trim()) {
        throw new Error("Vendor mobile number is required — the vendor logs in with this number.");
      }
      if (!/^\d{4,10}$/.test(args.vendor_pin)) {
        throw new Error("Vendor PIN is required and must be 4–10 digits.");
      }
      const existingRests = await db.select().from(schema.restaurants);
      const wantPhone = normalizePhone(args.phone);
      if (
        existingRests.some(
          (r: any) => r.phone && normalizePhone(r.phone) === wantPhone,
        )
      ) {
        throw new Error(
          "This mobile number is already used by another restaurant. Please enter a different vendor number.",
        );
      }
      if (args.delivery_time_max < args.delivery_time_min) {
        throw new Error("Delivery time (max) cannot be less than min.");
      }
      const inserted = await db
        .insert(schema.restaurants)
        .values({
          name: args.name,
          area: args.area,
          cuisine: args.cuisine,
          address: args.address,
          mapsUrl: args.maps_url,
          phone: args.phone,
          vendorPin: args.vendor_pin,
          deliveryFee: args.delivery_fee,
          minOrder: args.min_order,
          isOpen: 1,
          rating: 0,
          reviewCount: 0,
          deliveryTimeMin: args.delivery_time_min,
          deliveryTimeMax: args.delivery_time_max,
          discountPercent: args.discount_percent,
          voucherCode: args.voucher_code,
          photoUrl: validatePhotoUrl(args.photo_url),
          lat: args.lat ?? null,
          lng: args.lng ?? null,
        })
        .returning({ id: schema.restaurants.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not save restaurant.");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  // ---- Vendor app (user order 2026-12-03 — 3 alag apps) ----
  // Vendor sirf APNE restaurant ko dekhta hai: phone + owner-set PIN se
  // login, phir har call mein restaurant_id + pin verify hota hai. PIN
  // kabhi response mein nahi aata, aur getCatalog bhi phone/PIN nahi deta.
  setVendorPin: defineAction({
    description:
      "Owner kisi restaurant vendor PIN set ya badal deta hai (4–10 digits). Sirf Owner kar sakta hai.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      pin: z.string().trim().max(10).default(""),
      token: z.string().trim().max(200).default(""),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      if (!/^\d{4,10}$/.test(args.pin)) {
        throw new Error("Vendor PIN must be 4–10 digits.");
      }
      await db
        .update(schema.restaurants)
        .set({ vendorPin: args.pin })
        .where(eq(schema.restaurants.id, args.restaurant_id));
      // PIN badla to purane vendor sessions khatam — vendor ko naye PIN
      // se ek dafa dobara login karna hoga, saaf login screen milegi.
      await db
        .delete(schema.vendorSessions)
        .where(eq(schema.vendorSessions.restaurantId, args.restaurant_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  vendorLogin: defineAction({
    description:
      "Vendor apne restaurant ke phone number + owner-set PIN se login karta hai.",
    request: z.object({
      phone: z.string().trim().min(7).max(20),
      pin: z.string().trim().min(4).max(10),
    }),
    response: z.object({
      restaurant_id: z.number(),
      name: z.string(),
      area: z.string(),
      token: z.string(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.restaurants);
      const want = normalizePhone(args.phone);
      const rest = rows.find(
        (r: any) => r.phone && normalizePhone(r.phone) === want,
      );
      if (!rest)
        throw new Error(
          "No restaurant found for this number. Ask the owner to check the number.",
        );
      if (!rest.vendorPin || rest.vendorPin !== args.pin)
        throw new Error("Wrong vendor PIN. Get the PIN from the owner.");
      const token = await issueVendorSession(db, rest.id);
      return {
        restaurant_id: rest.id,
        name: rest.name,
        area: rest.area,
        token,
      };
    },
  }),

  vendorLogout: defineAction({
    description:
      "Vendor logout — server session token khatam ho jata hai, dobara login par PIN lagega.",
    request: z.object({ token: z.string().trim().max(200).default("") }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      if (args.token) {
        await db
          .delete(schema.vendorSessions)
          .where(
            eq(schema.vendorSessions.tokenHash, await sha256(args.token)),
          );
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  ownerRestaurantPhones: defineAction({
    description:
      "Owner ko har restaurant ka vendor login number deta hai. Customer catalog mein phone nahi jata. Sirf Owner kar sakta hai.",
    request: z.object({}),
    response: z.object({
      phones: z.array(
        z.object({ restaurant_id: z.number(), phone: z.string() }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.restaurants)
        .orderBy(asc(schema.restaurants.id));
      return {
        phones: rows.map((r: any) => ({
          restaurant_id: r.id,
          phone: r.phone,
        })),
      };
    },
  }),

  vendorOrders: defineAction({
    description:
      "Vendor ko SIRF us ke apne restaurant ke orders dikhata hai — doosre restaurant ke orders kabhi nahi.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      pin: z.string().trim().max(10).default(""),
      token: z.string().trim().max(200).default(""),
      limit: z.number().int().positive().max(200).default(100),
    }),
    response: z.object({ orders: z.array(orderShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireVendor(db, args.restaurant_id, args.pin, args.token);
      const rows = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.restaurantId, args.restaurant_id))
        .orderBy(desc(schema.orders.id))
        .limit(args.limit);
      return { orders: rows.map((r) => toOrder(r)) };
    },
  }),

  vendorSetOrderStatus: defineAction({
    description:
      "Vendor apne order ka status badalta hai — qubool, tayyari, tayyar (ready), ya cancel. Sirf apne restaurant ke orders par.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      pin: z.string().trim().max(10).default(""),
      token: z.string().trim().max(200).default(""),
      order_id: z.number().int().positive(),
      status: z.enum(["accepted", "preparing", "ready", "cancelled"]),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await requireVendor(db, args.restaurant_id, args.pin, args.token);
      const rows = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, args.order_id))
        .limit(1);
      const order = rows[0];
      if (!order) throw new Error("Order not found.");
      if (order.restaurantId !== args.restaurant_id)
        throw new Error("This order does not belong to your restaurant.");
      // Vendor cancel (2026-12-29): order raste mein tha + rider
      // assigned tha to khana wapas aayega (return flow, reason
      // vendor_cancelled); pickup se pehle ho to plain cancel.
      // Delivered order cancel nahi hota.
      if (args.status === "cancelled") {
        await cancelOrderWithReturn(db, order, "vendor_cancelled");
        ctx.invalidateQueries();
        return { ok: true };
      }
      const now = new Date();
      await db
        .update(schema.orders)
        .set({
          status: args.status,
          updatedAt: now,
          // Vendor ke har step ka waqt Owner tab ke liye record karo;
          // pehla waqt hi rahe agar dobara tap ho jaye.
          ...(args.status === "accepted" && !order.vendorAcceptedAt
            ? { vendorAcceptedAt: now }
            : {}),
          ...(args.status === "preparing"
            ? {
                ...(order.vendorAcceptedAt ? {} : { vendorAcceptedAt: now }),
                ...(order.vendorPreparingAt ? {} : { vendorPreparingAt: now }),
              }
            : {}),
          ...(args.status === "ready"
            ? {
                ...(order.vendorAcceptedAt ? {} : { vendorAcceptedAt: now }),
                ...(order.vendorReadyAt ? {} : { vendorReadyAt: now }),
              }
            : {}),
        })
        .where(eq(schema.orders.id, args.order_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  vendorMenu: defineAction({
    description: "Vendor ko us ke apne restaurant ka menu dikhata hai.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      pin: z.string().trim().max(10).default(""),
      token: z.string().trim().max(200).default(""),
    }),
    response: z.object({
      items: z.array(menuItemShape),
      // Menu food photos (2026-12-27): vendor apni banner photo preview
      // yahin se dekhta hai.
      restaurant_photo_url: z.string(),
      discount_percent: z.number(),
      delivery_time_min: z.number(),
      delivery_time_max: z.number(),
      rating: z.number(),
      review_count: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rest = await requireVendor(db, args.restaurant_id, args.pin, args.token);
      const rows = await db
        .select()
        .from(schema.menuItems)
        .where(eq(schema.menuItems.restaurantId, args.restaurant_id))
        .orderBy(asc(schema.menuItems.id));
      return {
        items: rows.map((i) => toMenuItem(i)),
        restaurant_photo_url: rest.photoUrl ?? "",
        discount_percent: rest.discountPercent ?? 0,
        delivery_time_min: rest.deliveryTimeMin ?? 30,
        delivery_time_max: rest.deliveryTimeMax ?? 45,
        rating: rest.rating ?? 0,
        review_count: rest.reviewCount ?? 0,
      };
    },
  }),

  vendorAddMenuItem: defineAction({
    description: "Vendor apne menu mein nayi dish add karta hai.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      pin: z.string().trim().max(10).default(""),
      token: z.string().trim().max(200).default(""),
      name: z.string().trim().min(1).max(100),
      description: z.string().trim().max(200).default(""),
      price: z.number().int().min(1).max(1000000),
      // Foodpanda-style CORE (2026-12-03): category + options seedha
      // add karte waqt bhi diye ja sakte hain.
      category: z.string().trim().max(60).default(""),
      options: z.array(itemOptionGroupShape).max(10).default([]),
      // Menu food photos (2026-12-27): optional dish photo data URL.
      photo_url: z.string().default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireVendor(db, args.restaurant_id, args.pin, args.token);
      const inserted = await db
        .insert(schema.menuItems)
        .values({
          restaurantId: args.restaurant_id,
          name: args.name,
          description: args.description,
          price: args.price,
          available: 1,
          category: args.category,
          optionsJson: JSON.stringify(args.options),
          photoUrl: validatePhotoUrl(args.photo_url),
        })
        .returning({ id: schema.menuItems.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not save item.");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  vendorSetMenuItemAvailable: defineAction({
    description: "Vendor apni dish ko available ya khatam mark karta hai.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      pin: z.string().trim().max(10).default(""),
      token: z.string().trim().max(200).default(""),
      item_id: z.number().int().positive(),
      available: z.boolean(),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await requireVendor(db, args.restaurant_id, args.pin, args.token);
      await requireVendorItem(db, args.restaurant_id, args.item_id);
      await db
        .update(schema.menuItems)
        .set({ available: args.available ? 1 : 0 })
        .where(eq(schema.menuItems.id, args.item_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  vendorSetMenuItemPrice: defineAction({
    description: "Vendor apni dish price badalta hai.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      pin: z.string().trim().max(10).default(""),
      token: z.string().trim().max(200).default(""),
      item_id: z.number().int().positive(),
      price: z.number().int().min(1).max(1000000),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await requireVendor(db, args.restaurant_id, args.pin, args.token);
      await requireVendorItem(db, args.restaurant_id, args.item_id);
      await db
        .update(schema.menuItems)
        .set({ price: args.price })
        .where(eq(schema.menuItems.id, args.item_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  vendorDeleteMenuItem: defineAction({
    description: "Vendor apni dish menu se hata deta hai.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      pin: z.string().trim().max(10).default(""),
      token: z.string().trim().max(200).default(""),
      item_id: z.number().int().positive(),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await requireVendor(db, args.restaurant_id, args.pin, args.token);
      await requireVendorItem(db, args.restaurant_id, args.item_id);
      await db
        .delete(schema.menuItems)
        .where(eq(schema.menuItems.id, args.item_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // Menu food photos (2026-12-27): vendor apni dish ki real photo lagata
  // hai — gallery/camera se pick, client compress karke data URL bhejta
  // hai. photo_url empty bhejne se photo remove ho jati hai.
  vendorSetMenuItemPhoto: defineAction({
    description: "Vendor sets or removes the photo of one of his dishes. Empty photo_url removes it.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      pin: z.string().trim().max(10).default(""),
      token: z.string().trim().max(200).default(""),
      item_id: z.number().int().positive(),
      photo_url: z.string().default(""),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await requireVendor(db, args.restaurant_id, args.pin, args.token);
      await requireVendorItem(db, args.restaurant_id, args.item_id);
      await db
        .update(schema.menuItems)
        .set({ photoUrl: validatePhotoUrl(args.photo_url) })
        .where(eq(schema.menuItems.id, args.item_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  vendorSetRestaurantPhoto: defineAction({
    description: "Vendor sets or removes his restaurant banner photo. Empty photo_url removes it.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      pin: z.string().trim().max(10).default(""),
      token: z.string().trim().max(200).default(""),
      photo_url: z.string().default(""),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await requireVendor(db, args.restaurant_id, args.pin, args.token);
      await db
        .update(schema.restaurants)
        .set({ photoUrl: validatePhotoUrl(args.photo_url) })
        .where(eq(schema.restaurants.id, args.restaurant_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  vendorSales: defineAction({
    description:
      "Vendor ko us ke restaurant ki aaj ki sales summary dikhata hai — aaj ke orders, delivered, aaj ki kamai aur active orders.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      pin: z.string().trim().max(10).default(""),
      token: z.string().trim().max(200).default(""),
    }),
    response: z.object({
      today_orders: z.number(),
      today_delivered: z.number(),
      today_revenue: z.number(),
      active_orders: z.number(),
      total_orders: z.number(),
      total_revenue: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireVendor(db, args.restaurant_id, args.pin, args.token);
      const rows = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.restaurantId, args.restaurant_id));
      const startOfDay = karachiStartOfDay();
      const today = rows.filter((o) => o.createdAt >= startOfDay);
      const todayDelivered = rows.filter(
        (o) => o.status === "delivered" && deliveredAtOf(o) >= startOfDay,
      );
      return {
        today_orders: today.length,
        today_delivered: todayDelivered.length,
        // Vendor ki kamai = khana ki rakam (commission minus), total
        // nahi — delivery/platform/VAT vendor ke nahi hain.
        today_revenue: todayDelivered.reduce((s, o) => s + vendorNetOf(o), 0),
        active_orders: rows.filter((o) =>
          ["new", "accepted", "preparing", "ready", "on_the_way"].includes(
            o.status,
          ),
        ).length,
        total_orders: rows.length,
        total_revenue: rows
          .filter((o) => o.status === "delivered")
          .reduce((s, o) => s + vendorNetOf(o), 0),
      };
    },
  }),

  // ---- Payment ledger actions (2026-12-28) ----
  vendorPayments: defineAction({
    description:
      "Vendor apna payment hisaab dekhta hai — commission %, aaj ki kamai, pending payment, paid total, order-wise Paid/Partial/Pending aur payment history. Sirf apne restaurant ka (token auth).",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      pin: z.string().trim().max(10).default(""),
      token: z.string().trim().max(200).default(""),
    }),
    response: z.object({
      commission_percent: z.number(),
      today_net: z.number(),
      today_delivered: z.number(),
      pending: z.number(),
      paid_total: z.number(),
      orders: z.array(
        z.object({
          order_id: z.number(),
          delivered_at: z.string(),
          subtotal: z.number(),
          commission_amount: z.number(),
          net: z.number(),
          paid_amount: z.number(),
          status: z.enum(["paid", "partial", "pending"]),
        }),
      ),
      payments: z.array(paymentShape),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rest = await requireVendor(db, args.restaurant_id, args.pin, args.token);
      const rows = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.restaurantId, args.restaurant_id));
      const delivered = rows
        .filter((o) => o.status === "delivered")
        .sort((a, b) => b.id - a.id);
      const paidByOrder = await paidByOrderFor(db, "vendor");
      const startOfDay = karachiStartOfDay();
      const todayDelivered = delivered.filter(
        (o) => deliveredAtOf(o) >= startOfDay,
      );
      let pending = 0;
      let paidTotal = 0;
      const orderRows = delivered.slice(0, 100).map((o) => {
        const net = vendorNetOf(o);
        const paid = Math.min(paidByOrder.get(o.id) ?? 0, net);
        return {
          order_id: o.id,
          delivered_at: deliveredAtOf(o).toISOString(),
          subtotal: o.subtotal,
          commission_amount: commissionOf(o),
          net,
          paid_amount: paid,
          status: (paid >= net ? "paid" : paid > 0 ? "partial" : "pending") as
            | "paid"
            | "partial"
            | "pending",
        };
      });
      for (const o of delivered) {
        const net = vendorNetOf(o);
        const paid = Math.min(paidByOrder.get(o.id) ?? 0, net);
        paidTotal += paid;
        pending += net - paid;
      }
      const pays = await db
        .select()
        .from(schema.payments)
        .where(eq(schema.payments.restaurantId, args.restaurant_id))
        .orderBy(desc(schema.payments.id))
        .limit(50);
      return {
        commission_percent: rest.commissionPercent ?? 0,
        today_net: todayDelivered.reduce((s, o) => s + vendorNetOf(o), 0),
        today_delivered: todayDelivered.length,
        pending,
        paid_total: paidTotal,
        orders: orderRows,
        payments: pays.map(toPayment),
      };
    },
  }),

  ownerPayments: defineAction({
    description:
      "Owner payment board — kis vendor ko kitna dena hai, kis rider ko kitna dena hai aur rider ke paas cash kitna hai, aaj ki bachat aur VAT alag, payment history. Sirf Owner.",
    request: z.object({}),
    response: z.object({
      totals: z.object({
        vendor_pending: z.number(),
        rider_pending: z.number(),
        cash_with_riders: z.number(),
        today_owner_earning: z.number(),
        today_vat: z.number(),
        today_delivered: z.number(),
      }),
      vendors: z.array(
        z.object({
          restaurant_id: z.number(),
          name: z.string(),
          commission_percent: z.number(),
          pending: z.number(),
          paid_total: z.number(),
          today_net: z.number(),
          delivered_count: z.number(),
        }),
      ),
      riders: z.array(
        z.object({
          rider_id: z.number(),
          name: z.string(),
          pending_cash: z.number(),
          earning_total: z.number(),
          earning_pending: z.number(),
          earning_paid: z.number(),
          delivered_count: z.number(),
          blocked: z.boolean(),
        }),
      ),
      payments: z.array(paymentShape),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rests = await db.select().from(schema.restaurants);
      const allOrders = await db.select().from(schema.orders);
      const delivered = allOrders.filter((o) => o.status === "delivered");
      const vendorPaid = await paidByOrderFor(db, "vendor");
      const startOfDay = karachiStartOfDay();
      const todayDelivered = delivered.filter(
        (o) => deliveredAtOf(o) >= startOfDay,
      );
      const vendors = rests.map((r) => {
        const mine = delivered.filter((o) => o.restaurantId === r.id);
        let pending = 0;
        let paidTotal = 0;
        for (const o of mine) {
          const net = vendorNetOf(o);
          const paid = Math.min(vendorPaid.get(o.id) ?? 0, net);
          paidTotal += paid;
          pending += net - paid;
        }
        return {
          restaurant_id: r.id,
          name: r.name,
          commission_percent: r.commissionPercent ?? 0,
          pending,
          paid_total: paidTotal,
          today_net: todayDelivered
            .filter((o) => o.restaurantId === r.id)
            .reduce((s, o) => s + vendorNetOf(o), 0),
          delivered_count: mine.length,
        };
      });
      const riderRows = await db.select().from(schema.riders);
      const riders = [];
      for (const r of riderRows) {
        const money = await riderMoney(db, r.id);
        riders.push({
          rider_id: r.id,
          name: r.name,
          pending_cash: money.pendingCash,
          earning_total: money.earnings,
          earning_pending: money.earningPending,
          earning_paid: money.earningPaid,
          delivered_count: money.deliveredCount,
          blocked: money.blocked,
        });
      }
      const pays = await db
        .select()
        .from(schema.payments)
        .orderBy(desc(schema.payments.id))
        .limit(50);
      return {
        totals: {
          vendor_pending: vendors.reduce((s, v) => s + v.pending, 0),
          rider_pending: riders.reduce((s, r) => s + r.earning_pending, 0),
          cash_with_riders: riders.reduce((s, r) => s + r.pending_cash, 0),
          today_owner_earning: todayDelivered.reduce(
            (s, o) =>
              s + o.deliveryFee - riderPayOf(o) + o.platformFee + commissionOf(o),
            0,
          ),
          today_vat: todayDelivered.reduce((s, o) => s + o.vat, 0),
          today_delivered: todayDelivered.length,
        },
        vendors,
        riders,
        payments: pays.map(toPayment),
      };
    },
  }),

  recordPayment: defineAction({
    description:
      "Owner vendor ya rider ko payment record karta hai — amount pending se zyada nahi ho sakti, payment sab se purane unpaid delivered orders par FIFO lagti hai. Sirf Owner.",
    request: z.object({
      payee_type: z.enum(["vendor", "rider"]),
      payee_id: z.number().int().positive(),
      amount: z.number().int().positive(),
      method: z.enum(["cash", "jazzcash", "easypaisa", "sadapay", "bank"]),
      note: z.string().trim().max(200).default(""),
    }),
    response: z.object({ id: z.number(), pending_after: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const run = async (tx: any) => {
        let payeeName = "";
        let dueOrders: { order: LedgerOrder; due: number }[] = [];
        if (args.payee_type === "vendor") {
          const rests = await tx
            .select()
            .from(schema.restaurants)
            .where(eq(schema.restaurants.id, args.payee_id))
            .limit(1);
          if (!rests[0]) throw new Error("Restaurant not found.");
          payeeName = rests[0].name;
          const rows = await tx
            .select()
            .from(schema.orders)
            .where(eq(schema.orders.restaurantId, args.payee_id));
          const paidByOrder = await paidByOrderFor(tx, "vendor");
          dueOrders = rows
            .filter((o: LedgerOrder) => o.status === "delivered")
            .sort((a: LedgerOrder, b: LedgerOrder) => a.id - b.id)
            .map((o: LedgerOrder) => ({
              order: o,
              due: vendorNetOf(o) - Math.min(paidByOrder.get(o.id) ?? 0, vendorNetOf(o)),
            }))
            .filter((x: { due: number }) => x.due > 0);
        } else {
          const riderRows = await tx
            .select()
            .from(schema.riders)
            .where(eq(schema.riders.id, args.payee_id))
            .limit(1);
          if (!riderRows[0]) throw new Error("Rider not found.");
          payeeName = riderRows[0].name;
          const rows = await tx
            .select()
            .from(schema.orders)
            .where(eq(schema.orders.riderId, args.payee_id));
          const paidByOrder = await paidByOrderFor(tx, "rider");
          dueOrders = rows
            .filter((o: LedgerOrder) => o.status === "delivered")
            .sort((a: LedgerOrder, b: LedgerOrder) => a.id - b.id)
            .map((o: LedgerOrder) => ({
              order: o,
              due: riderPayOf(o) - Math.min(paidByOrder.get(o.id) ?? 0, riderPayOf(o)),
            }))
            .filter((x: { due: number }) => x.due > 0);
        }
        const pending = dueOrders.reduce((s, x) => s + x.due, 0);
        if (args.amount > pending)
          throw new Error(
            `Amount is more than the pending payment (Rs ${pending}).`,
          );
        const inserted = await tx
          .insert(schema.payments)
          .values({
            payeeType: args.payee_type,
            restaurantId: args.payee_type === "vendor" ? args.payee_id : null,
            riderId: args.payee_type === "rider" ? args.payee_id : null,
            payeeName,
            amount: args.amount,
            method: args.method,
            note: args.note,
          })
          .returning({ id: schema.payments.id });
        const paymentId = inserted[0]?.id;
        if (!paymentId) throw new Error("Could not save payment.");
        let left = args.amount;
        for (const x of dueOrders) {
          if (left <= 0) break;
          const alloc = Math.min(left, x.due);
          await tx.insert(schema.paymentAllocations).values({
            paymentId,
            orderId: x.order.id,
            amount: alloc,
          });
          left -= alloc;
        }
        return { id: paymentId, pending_after: pending - args.amount };
      };
      const result =
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        typeof (db as any).transaction === "function"
          ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
            await (db as any).transaction(run)
          : await run(db);
      ctx.invalidateQueries();
      return result;
    },
  }),

  setCommission: defineAction({
    description:
      "Owner kisi vendor ka commission % set karta hai (0–50). Default 0 hai; naya rate sirf aage ke delivered orders par lagega, purana hisaab snapshot se fix rehta hai. Sirf Owner.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      percent: z.number().int().min(0).max(50),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.restaurants)
        .set({ commissionPercent: args.percent })
        .where(eq(schema.restaurants.id, args.restaurant_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // Restaurant card offer (2026-12-28): discount % (0-50, vendor bear
  // karta hai — order total mein pehle se auto-apply hota hai, double
  // discount nahi) + delivery time window. Owner setRestaurantOffer se,
  // vendor apna vendorSetRestaurantOffer (token) se set karta hai.
  setRestaurantOffer: defineAction({
    description:
      "Owner sets a restaurant's discount percent (0-50) and delivery time window in minutes. Discount auto-applies to order totals.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      discount_percent: z.number().int().min(0).max(50),
      delivery_time_min: z.number().int().min(5).max(180),
      delivery_time_max: z.number().int().min(5).max(240),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      if (args.delivery_time_max < args.delivery_time_min) {
        throw new Error("Delivery time (max) cannot be less than min.");
      }
      await db
        .update(schema.restaurants)
        .set({
          discountPercent: args.discount_percent,
          deliveryTimeMin: args.delivery_time_min,
          deliveryTimeMax: args.delivery_time_max,
        })
        .where(eq(schema.restaurants.id, args.restaurant_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  vendorSetRestaurantOffer: defineAction({
    description:
      "Vendor sets own restaurant's discount percent (0-50) and delivery time window in minutes.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      pin: z.string().trim().max(10).default(""),
      token: z.string().trim().max(200).default(""),
      discount_percent: z.number().int().min(0).max(50),
      delivery_time_min: z.number().int().min(5).max(180),
      delivery_time_max: z.number().int().min(5).max(240),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await requireVendor(db, args.restaurant_id, args.pin, args.token);
      if (args.delivery_time_max < args.delivery_time_min) {
        throw new Error("Delivery time (max) cannot be less than min.");
      }
      await db
        .update(schema.restaurants)
        .set({
          discountPercent: args.discount_percent,
          deliveryTimeMin: args.delivery_time_min,
          deliveryTimeMax: args.delivery_time_max,
        })
        .where(eq(schema.restaurants.id, args.restaurant_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setRestaurantOpen: defineAction({
    description:
      "Opens or closes a restaurant for new orders. Owner bina pin/token bhejta hai (Owner cookie server layer par check hoti hai); Vendor app pin/token bhejta hai to requireVendor se verify hota hai — vendor sirf apna restaurant khol/band kar sakta hai.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      is_open: z.boolean(),
      pin: z.string().trim().max(10).default(""),
      token: z.string().trim().max(200).default(""),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      // Vendor rasta (2026-12-29): pin/token aaya ho to lazmi verify —
      // ghalat token/PIN par toggle nahi hoga. Dono khaali hon to Owner
      // rasta hai (cookie gate server layer par hai), purana behavior.
      if (args.pin || args.token) {
        await requireVendor(db, args.restaurant_id, args.pin, args.token);
      }
      await db
        .update(schema.restaurants)
        .set({ isOpen: args.is_open ? 1 : 0 })
        .where(eq(schema.restaurants.id, args.restaurant_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteRestaurant: defineAction({
    description: "Removes a restaurant and its menu items.",
    request: z.object({ restaurant_id: z.number().int().positive() }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.menuItems)
        .where(eq(schema.menuItems.restaurantId, args.restaurant_id));
      await db
        .delete(schema.restaurants)
        .where(eq(schema.restaurants.id, args.restaurant_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addMenuItem: defineAction({
    description: "Adds a dish to a restaurant's menu.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      name: z.string().trim().min(1).max(100),
      description: z.string().trim().max(200).default(""),
      price: z.number().int().min(1).max(1000000),
      // Foodpanda-style CORE (2026-12-03): category + options.
      category: z.string().trim().max(60).default(""),
      options: z.array(itemOptionGroupShape).max(10).default([]),
      // Menu food photos (2026-12-27): optional dish photo data URL.
      photo_url: z.string().default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const inserted = await db
        .insert(schema.menuItems)
        .values({
          restaurantId: args.restaurant_id,
          name: args.name,
          description: args.description,
          price: args.price,
          available: 1,
          category: args.category,
          optionsJson: JSON.stringify(args.options),
          photoUrl: validatePhotoUrl(args.photo_url),
        })
        .returning({ id: schema.menuItems.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not save item.");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  setMenuItemAvailable: defineAction({
    description: "Marks a menu item available or sold out.",
    request: z.object({
      item_id: z.number().int().positive(),
      available: z.boolean(),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.menuItems)
        .set({ available: args.available ? 1 : 0 })
        .where(eq(schema.menuItems.id, args.item_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteMenuItem: defineAction({
    description: "Removes a dish from a restaurant's menu.",
    request: z.object({ item_id: z.number().int().positive() }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.menuItems)
        .where(eq(schema.menuItems.id, args.item_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // Menu food photos (2026-12-27): owner kisi bhi dish/restaurant ki
  // photo laga ya hata sakta hai (empty photo_url = remove).
  setMenuItemPhoto: defineAction({
    description: "Owner sets or removes a dish photo. Empty photo_url removes it.",
    request: z.object({
      item_id: z.number().int().positive(),
      photo_url: z.string().default(""),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.menuItems)
        .set({ photoUrl: validatePhotoUrl(args.photo_url) })
        .where(eq(schema.menuItems.id, args.item_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setRestaurantPhoto: defineAction({
    description: "Owner sets or removes a restaurant banner photo. Empty photo_url removes it.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      photo_url: z.string().default(""),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.restaurants)
        .set({ photoUrl: validatePhotoUrl(args.photo_url) })
        .where(eq(schema.restaurants.id, args.restaurant_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  applyBusinessSettings: defineAction({
    description:
      "Applies Speedy Bites business settings to all existing restaurants: delivery fee Rs 150 and area DHA Lahore.",
    request: z.object({}),
    response: okResponse,
    handler: async (ctx): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.restaurants)
        .set({ deliveryFee: 150, area: "DHA Lahore" });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  ownerStatus: defineAction({
    description:
      "Batata hai ke is browser mein Owner tab khula hai ya PIN chahiye. Muse ke andar (jahan koi OWNER_PIN set nahi) Owner pehle se authenticated hota hai; public hosting par standalone server cookie check karta hai.",
    request: z.object({}),
    response: z.object({ authenticated: z.boolean() }),
    async handler() {
      let pinConfigured = false;
      try {
        pinConfigured = Boolean(
          typeof process !== "undefined" && process.env?.OWNER_PIN,
        );
      } catch {
        pinConfigured = false;
      }
      return { authenticated: !pinConfigured };
    },
  }),

  verifyOwnerPin: defineAction({
    description:
      "Owner PIN check karta hai. Public hosting par standalone server PIN milne par Owner cookie lagata hai; Muse ke andar PIN set nahi hota to ye action istemal nahi hota.",
    request: z.object({ pin: z.string().trim().min(1).max(32) }),
    response: z.object({ ok: z.boolean() }),
    async handler(_ctx, args) {
      let pin = "";
      try {
        pin =
          typeof process !== "undefined" ? (process.env?.OWNER_PIN ?? "") : "";
      } catch {
        pin = "";
      }
      if (!pin) throw new Error("Owner PIN is not set.");
      return { ok: args.pin === pin };
    },
  }),
};
