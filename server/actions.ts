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
import { asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";

const okResponse = z.object({ ok: z.literal(true) });

const restaurantShape = z.object({
  id: z.number(),
  name: z.string(),
  area: z.string(),
  cuisine: z.string(),
  delivery_fee: z.number(),
  min_order: z.number(),
  is_open: z.boolean(),
});

const menuItemShape = z.object({
  id: z.number(),
  restaurant_id: z.number(),
  name: z.string(),
  description: z.string(),
  price: z.number(),
  available: z.boolean(),
});

const riderShape = z.object({
  id: z.number(),
  name: z.string(),
  phone: z.string(),
  vehicle: z.string(),
  area: z.string(),
  status: z.enum(["pending", "approved", "rejected"]),
  created_at: z.string(),
});

const orderItemShape = z.object({
  name: z.string(),
  price: z.number(),
  qty: z.number(),
});

const orderShape = z.object({
  id: z.number(),
  customer_name: z.string(),
  customer_phone: z.string(),
  address: z.string(),
  area: z.string(),
  restaurant_id: z.number(),
  restaurant_name: z.string(),
  items: z.array(orderItemShape),
  subtotal: z.number(),
  delivery_fee: z.number(),
  total: z.number(),
  note: z.string(),
  status: z.enum([
    "new",
    "accepted",
    "preparing",
    "on_the_way",
    "delivered",
    "cancelled",
  ]),
  rider_id: z.number().nullable(),
  rider_name: z.string(),
  created_at: z.string(),
});

type OrderRow = typeof schema.orders.$inferSelect;

function toOrder(row: OrderRow): z.infer<typeof orderShape> {
  let items: z.infer<typeof orderItemShape>[] = [];
  try {
    const parsed: unknown = JSON.parse(row.itemsJson);
    if (Array.isArray(parsed)) {
      items = parsed
        .filter(
          (i): i is { name: string; price: number; qty: number } =>
            typeof i === "object" &&
            i !== null &&
            typeof (i as { name?: unknown }).name === "string" &&
            typeof (i as { price?: unknown }).price === "number" &&
            typeof (i as { qty?: unknown }).qty === "number",
        )
        .map((i) => ({ name: i.name, price: i.price, qty: i.qty }));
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
    restaurant_id: row.restaurantId,
    restaurant_name: row.restaurantName,
    items,
    subtotal: row.subtotal,
    delivery_fee: row.deliveryFee,
    total: row.total,
    note: row.note,
    status: row.status,
    rider_id: row.riderId,
    rider_name: row.riderName,
    created_at: row.createdAt.toISOString(),
  };
}

const orderStatusEnum = z.enum([
  "new",
  "accepted",
  "preparing",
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
          delivery_fee: r.deliveryFee,
          min_order: r.minOrder,
          is_open: r.isOpen === 1,
          items: items
            .filter((i) => i.restaurantId === r.id)
            .map((i) => ({
              id: i.id,
              restaurant_id: i.restaurantId,
              name: i.name,
              description: i.description,
              price: i.price,
              available: i.available === 1,
            })),
        })),
      };
    },
  }),

  placeOrder: defineAction({
    description:
      "Places a cash-on-delivery order from a customer and returns the new order id and total.",
    request: z.object({
      customer_name: z.string().trim().min(1).max(80),
      customer_phone: z.string().trim().min(7).max(20),
      address: z.string().trim().min(5).max(300),
      area: z.string().trim().max(80).default(""),
      restaurant_id: z.number().int().positive(),
      items: z
        .array(
          z.object({
            menu_item_id: z.number().int().positive(),
            qty: z.number().int().min(1).max(50),
          }),
        )
        .min(1)
        .max(50),
      note: z.string().trim().max(300).default(""),
    }),
    response: z.object({ order_id: z.number(), total: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const restRows = await db
        .select()
        .from(schema.restaurants)
        .where(eq(schema.restaurants.id, args.restaurant_id))
        .limit(1);
      const rest = restRows[0];
      if (!rest) throw new Error("Restaurant nahi mila.");
      if (rest.isOpen !== 1) throw new Error("Ye restaurant abhi band hai.");

      const menuRows = await db
        .select()
        .from(schema.menuItems)
        .where(eq(schema.menuItems.restaurantId, args.restaurant_id));
      const byId = new Map(menuRows.map((m) => [m.id, m]));

      const lines: { name: string; price: number; qty: number }[] = [];
      let subtotal = 0;
      for (const want of args.items) {
        const item = byId.get(want.menu_item_id);
        if (!item) throw new Error("Menu item nahi mila.");
        if (item.available !== 1)
          throw new Error(`"${item.name}" abhi available nahi hai.`);
        lines.push({ name: item.name, price: item.price, qty: want.qty });
        subtotal += item.price * want.qty;
      }
      if (subtotal < rest.minOrder) {
        throw new Error(
          `Is restaurant ka minimum order Rs ${rest.minOrder} hai.`,
        );
      }
      const total = subtotal + rest.deliveryFee;
      const now = new Date();
      const inserted = await db
        .insert(schema.orders)
        .values({
          customerName: args.customer_name,
          customerPhone: args.customer_phone,
          address: args.address,
          area: args.area,
          restaurantId: rest.id,
          restaurantName: rest.name,
          itemsJson: JSON.stringify(lines),
          subtotal,
          deliveryFee: rest.deliveryFee,
          total,
          note: args.note,
          status: "new",
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: schema.orders.id });
      const row = inserted[0];
      if (!row) throw new Error("Order save nahi ho saka.");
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
      return { orders: rows.map(toOrder) };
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
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const existing = await db
        .select()
        .from(schema.riders)
        .where(eq(schema.riders.phone, args.phone))
        .limit(1);
      if (existing[0]) {
        throw new Error(
          "Is number se pehle hi registration ho chuki hai. Owner se rabta karein.",
        );
      }
      const inserted = await db
        .insert(schema.riders)
        .values({
          name: args.name,
          phone: args.phone,
          vehicle: args.vehicle,
          area: args.area,
          status: "pending",
        })
        .returning({ id: schema.riders.id });
      const row = inserted[0];
      if (!row) throw new Error("Registration save nahi ho saki.");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  listRiders: defineAction({
    description: "Lists all rider registrations with their approval status.",
    request: z.object({}),
    response: z.object({ riders: z.array(riderShape) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.riders)
        .orderBy(desc(schema.riders.id));
      return {
        riders: rows.map((r) => ({
          id: r.id,
          name: r.name,
          phone: r.phone,
          vehicle: r.vehicle,
          area: r.area,
          status: r.status,
          created_at: r.createdAt.toISOString(),
        })),
      };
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
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const counts = {
        new: all.filter((o) => o.status === "new").length,
        active: all.filter((o) =>
          ["accepted", "preparing", "on_the_way"].includes(o.status),
        ).length,
        delivered: all.filter((o) => o.status === "delivered").length,
        cancelled: all.filter((o) => o.status === "cancelled").length,
        revenue_today: all
          .filter(
            (o) => o.status === "delivered" && o.createdAt >= startOfDay,
          )
          .reduce((sum, o) => sum + o.total, 0),
      };
      return { orders: rows.map(toOrder), counts };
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
      await db
        .update(schema.orders)
        .set({ status: args.status, updatedAt: new Date() })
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
      if (!rider) throw new Error("Rider nahi mila.");
      if (rider.status !== "approved")
        throw new Error("Sirf approved rider ko order diya ja sakta hai.");
      await db
        .update(schema.orders)
        .set({
          riderId: rider.id,
          riderName: rider.name,
          updatedAt: new Date(),
        })
        .where(eq(schema.orders.id, args.order_id));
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
      delivery_fee: z.number().int().min(0).max(10000).default(150),
      min_order: z.number().int().min(0).max(100000).default(0),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const inserted = await db
        .insert(schema.restaurants)
        .values({
          name: args.name,
          area: args.area,
          cuisine: args.cuisine,
          deliveryFee: args.delivery_fee,
          minOrder: args.min_order,
          isOpen: 1,
        })
        .returning({ id: schema.restaurants.id });
      const row = inserted[0];
      if (!row) throw new Error("Restaurant save nahi ho saka.");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  setRestaurantOpen: defineAction({
    description: "Opens or closes a restaurant for new orders.",
    request: z.object({
      restaurant_id: z.number().int().positive(),
      is_open: z.boolean(),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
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
        })
        .returning({ id: schema.menuItems.id });
      const row = inserted[0];
      if (!row) throw new Error("Item save nahi ho saka.");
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
      if (!pin) throw new Error("Owner PIN set nahi hai.");
      return { ok: args.pin === pin };
    },
  }),
};
