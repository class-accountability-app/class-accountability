// 特定商取引法に基づく表記 (/legal) and the payment rules shown on /pricing,
// the terms and the Plan card.

// The seller's name as the law requires it to be published: an individual's
// legal name, the same as on the Stripe account. "Study Pods" alone is not
// allowed, because it is a service name and not a registered company. If this
// is ever null, /legal shows a draft notice and a placeholder, and a LIVE
// Stripe key turns no card button on (cardPaymentsEnabled in
// lib/stripe-checkout.ts), so an unfinished page can never take real money. A
// test key works on previews either way.
export const SELLER_NAME: string | null = 'Sai Myat Pyi Aye'

export function sellerReady(name: string | null = SELLER_NAME): boolean {
  return typeof name === 'string' && name.trim().length > 0
}

// The last day a class made before 0057 stays free (its `legacy` plan).
export const LEGACY_FREE_UNTIL = '2027-03-31'
