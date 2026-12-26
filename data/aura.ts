// Everything that is specific to the brand lives here: policies and starting orders.
import type { Order } from "@/lib/types";

export const BRAND = "Aura Skincare";

export const POLICIES = `
- Shipping: Free on orders of ₹499 and above. Below ₹499, shipping is ₹50. Delivery takes 3 to 5 business days.
- Returns: Accepted within 7 days of delivery, only for unopened, unused items in original packaging.
- Damaged or defective items: Must be reported within 48 hours of delivery, with photos, for a replacement.
- Cancellation: Allowed only while the order is in Processing. Once it is Shipped or Out for Delivery it cannot be cancelled, but the customer may refuse it at the door.
- Cash on Delivery (COD): Available for orders up to ₹2,500. Cash or UPI at the door.
- Discounts: Mention an offer only if it appears in the manager's notes.
- Skin and health questions: Never give medical advice. Suggest speaking to a doctor.
`.trim();

export const SEED_ORDERS: Order[] = [
  { order_id: "ORD-101", customer: "Priya Sharma", phone_last4: "4321", item: "Vitamin C Serum (30ml)", value: 699, payment: "Prepaid", status: "Out for Delivery", notes: "BlueDart BD-982103. Expected by 6 PM today.", delivered_days_ago: null },
  { order_id: "ORD-102", customer: "Rahul Verma", phone_last4: "8890", item: "Hydrating Sunscreen SPF 50", value: 499, payment: "Prepaid", status: "Delivered", notes: "Delhivery DL-441029. Delivered 14 days ago.", delivered_days_ago: 14 },
  { order_id: "ORD-103", customer: "Ananya Patel", phone_last4: "1177", item: "Green Tea Face Wash + Toner", value: 850, payment: "COD", status: "Processing", notes: "Ordered 3 hours ago.", delivered_days_ago: null },
  { order_id: "ORD-104", customer: "Karan Mehta", phone_last4: "5602", item: "Night Repair Cream", value: 1250, payment: "Prepaid", status: "Delivered", notes: "BlueDart BD-982377. Delivered 3 days ago.", delivered_days_ago: 3 },
  { order_id: "ORD-105", customer: "Sneha Iyer", phone_last4: "7345", item: "Skincare Gift Box", value: 2799, payment: "Prepaid", status: "Shipped", notes: "Delhivery DL-441506. Expected in 2 days.", delivered_days_ago: null },
  { order_id: "ORD-106", customer: "Imran Khan", phone_last4: "2468", item: "Rose Toner (glass bottle)", value: 450, payment: "COD", status: "Delivered", notes: "BlueDart BD-982410. Delivered yesterday.", delivered_days_ago: 1 },
];
