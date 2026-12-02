/**
 * Where to go after signing in, from `?next=`. Only same-origin paths: a value
 * like `//evil.com` or `/\evil.com` is a protocol-relative URL to another
 * site, which would turn the login page into an open redirect.
 */
export function safeNext(raw: string | null | undefined, fallback = '/apply'): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return fallback
  return raw
}
