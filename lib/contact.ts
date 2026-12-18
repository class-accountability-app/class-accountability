// The project's contact address: the delete-account page, the privacy policy,
// the terms and the public footer all use it.
export const CONTACT_EMAIL = 'contact@study-pods.org'

export const PRIVACY_POLICY_PATH = '/privacy'

// 利用規約 (a draft since 2026-12-17).
export const TERMS_PATH = '/terms'

// 料金 and 特定商取引法に基づく表記 (2026-12-18, with the class plans).
export const PRICING_PATH = '/pricing'
export const LEGAL_PATH = '/legal'

// 設定 → アカウントを削除.
export const DELETE_ACCOUNT_PATH = '/settings/delete-account'

// Where the landing page says 「アカウントを削除しました」 (only a notice; anyone
// can open it, and it says nothing about who was deleted).
export const ACCOUNT_DELETED_PATH = '/?deleted=1'

export function dataDeletionHref(subject: string): string {
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}`
}
