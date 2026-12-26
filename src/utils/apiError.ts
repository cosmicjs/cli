/**
 * The message in an API error response. A plan-limit error also names the
 * command that lifts the limit, so it goes on its own line where a person or an
 * agent can copy it.
 */
export function apiErrorMessage(data: unknown, fallback: string): string {
  const body = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
  const message = (body.message as string) || (body.error as string) || fallback;
  return typeof body.upgrade_command === 'string'
    ? `${message}\nTo lift this limit, run: ${body.upgrade_command}`
    : message;
}
