import "server-only";

import { tenantDb, type Workspace } from "@/lib/auth/workspace";

/** manage_billing (tenant layer). Read-only: billing documents are written by RingFlow, never by users. */
export async function getBilling(ws: Workspace) {
  const t = await tenantDb(ws);
  const [sub, invoices, payments] = await Promise.all([
    t.findOne("subscriptions"),
    t.find("invoices", {}, { sort: { issuedAt: -1 }, limit: 24 }),
    t.find("payments", {}, { sort: { paidAt: -1 }, limit: 24 }),
  ]);
  const invoiceNumber = new Map(invoices.map((i) => [i._id.toHexString(), i.invoiceNumber]));
  return {
    subscription: sub
      ? {
          plan_name: sub.planName,
          status: sub.status,
          billing_interval: sub.billingInterval,
          price_amount: sub.priceAmount,
          currency: sub.currency,
          current_period_start: sub.currentPeriodStart,
          current_period_end: sub.currentPeriodEnd,
          cancel_at_period_end: sub.cancelAtPeriodEnd,
          is_sample: sub.isSample,
        }
      : null,
    invoices: invoices.map((i) => ({
      id: i._id.toHexString(),
      invoice_number: i.invoiceNumber,
      period_start: i.periodStart,
      period_end: i.periodEnd,
      amount: i.amount,
      currency: i.currency,
      status: i.status,
      issued_at: i.issuedAt.toISOString(),
      is_sample: i.isSample,
    })),
    payments: payments.map((p) => ({
      id: p._id.toHexString(),
      amount: p.amount,
      currency: p.currency,
      status: p.status,
      method_label: p.methodLabel,
      paid_at: p.paidAt.toISOString(),
      is_sample: p.isSample,
      invoice_number: p.invoiceId ? (invoiceNumber.get(p.invoiceId.toHexString()) ?? null) : null,
    })),
  };
}
