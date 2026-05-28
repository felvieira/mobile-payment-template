/**
 * Admin authorization helper.
 *
 * A user is considered an admin when their email is present in the
 * ADMIN_EMAILS environment variable (comma-separated list).
 */
export function isAdmin(email?: string | null): boolean {
  if (!email) return false

  const adminEmails = (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)

  return adminEmails.includes(email.trim().toLowerCase())
}
