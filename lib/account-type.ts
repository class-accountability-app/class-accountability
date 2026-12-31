// An account is a student or a teacher, and stays that (0072). The database
// keeps the two flags apart (profiles_one_type) and decides who may join or
// create a class; this only reads them. null: the account hasn't answered yet
// and /welcome asks.
export type AccountType = 'student' | 'teacher'

export type AccountFlags = { can_create_classes?: boolean | null; is_student?: boolean | null }

export function accountType(profile: AccountFlags | null | undefined): AccountType | null {
  if (profile?.can_create_classes) return 'teacher'
  return profile?.is_student ? 'student' : null
}
