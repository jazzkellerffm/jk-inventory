export type ReceiptItem = { name: string; quantity: number | null; categories?: string[]; catalogItem?: boolean; nonProduct?: boolean };
export type Payment = { id: string; at: string; amount: number; currency: string; summary?: string; items: ReceiptItem[] };
export type BarFeed = {
  asOf: string;
  recentCount: number;
  paidEffort: number;
  missingReceiptDetails: boolean;
  eveningCents: number;
  buckets: number[];
  payments: Payment[];
};
export type DrinkOrder = {
  id: string;
  at: string;
  table: string;
  status: "open" | "served";
  items: { name: string; quantity: number }[];
};
export type DrinkFeed = { asOf: string; openEffort: number; orders: DrinkOrder[] };
export type FeedState = "ready" | "setup" | "unavailable";
export type Shift = { date: string; names: string[]; role?: string; note?: string; start?: string; status?: "confirmed" | "tentative" };
export type StaffBoard = {
  feed: BarFeed | null;
  feedState: FeedState;
  drinks: DrinkFeed | null;
  drinksState: FeedState;
  shifts: Shift[];
  scheduleError: boolean;
};
export type BestsellerFeed = { totalQuantity?:number; products:{id?:string;name:string;quantity:number;sumup?:number;included?:number}[]; sumupTotal?:number; includedTotal?:number; incomplete:number; excluded?:number; asOf:string };
