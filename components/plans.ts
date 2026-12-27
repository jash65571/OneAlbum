export const offers = {
  plus_month: { name: "Plus", cents: 400, interval: "month", gb: 4, album: 2 },
  plus_year: { name: "Plus", cents: 3600, interval: "year", gb: 4, album: 2 },
  studio_month: {
    name: "Studio",
    cents: 700,
    interval: "month",
    gb: 5,
    album: 3,
  },
  studio_year: {
    name: "Studio",
    cents: 6600,
    interval: "year",
    gb: 5,
    album: 3,
  },
  event: { name: "Event pass", cents: 600, interval: "once", gb: 3, album: 2 },
} as const;
export type Sku = keyof typeof offers;
export const skus = Object.keys(offers) as Sku[];
export const categories = [
  "Report abuse",
  "Privacy request",
  "Copyright",
  "Billing",
  "Refund",
  "Account access",
  "Accessibility",
  "Appeal",
  "Technical help",
] as const;
export const policyVersion = "2026-12-27";
export type Ticket = {
  id: string;
  category: string;
  album: string | null;
  media: string | null;
  status: string;
  updated: number;
  version: number;
  owner?: string;
};
export type Letter = { staff: number; body: string; at: number };
export type Order = {
  id: string;
  sku: Sku;
  status: string;
  active: number;
  cancel: number;
  until: number;
  created: number;
  closed: number;
  album: string | null;
};
export type Payment = {
  id: string;
  amount: number;
  refunded: number;
  dispute: string | null;
  at: number;
  status: string;
  orderId: string;
};
export type Billing = {
  enabled: boolean;
  mode: "test" | "live" | "off";
  portal: boolean;
  orders: Order[];
  payments: Payment[];
  more: boolean;
  operator: boolean;
  restricted: boolean;
};
export const usd = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    n / 100,
  );
