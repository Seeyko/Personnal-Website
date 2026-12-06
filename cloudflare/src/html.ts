// Helpers mirroring the Go html/template behaviour of the old SSR backend.

/** HTML-escapes like Go's html/template (text and attribute contexts). */
export function esc(v: unknown): string {
  return String(v ?? '').replace(/[&'<>"+\u0000]/g, (c) =>
    ({ '&': '&amp;', "'": '&#39;', '<': '&lt;', '>': '&gt;', '"': '&#34;', '+': '&#43;', '\u0000': '�' })[c]!,
  );
}

/** Go template truthiness: false, 0, "", nil and empty collections are false. */
export function truthy(v: unknown): boolean {
  if (Array.isArray(v)) return v.length > 0;
  return Boolean(v);
}

/** Cuts a string to n characters (runes), adding "..." when cut. */
export function truncate(s: string, n: number): string {
  const chars = Array.from(s ?? '');
  return chars.length <= n ? s : chars.slice(0, n).join('') + '...';
}

const MONTHS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "16 janvier 2026" in French, "January 16, 2026" otherwise. */
export function formatDate(iso: string, lang: string): string {
  const d = new Date(iso);
  const day = d.getUTCDate();
  const year = d.getUTCFullYear();
  return lang === 'fr' ? `${day} ${MONTHS_FR[d.getUTCMonth()]} ${year}` : `${MONTHS_EN[d.getUTCMonth()]} ${day}, ${year}`;
}

/** YYYY-MM-DD */
export function isoDate(iso: string): string {
  return new Date(iso).toISOString().slice(0, 10);
}

/** JSON safe to inline in a <script> (escapes <, > and & like Go's json.Marshal). */
export function jsonForScript(v: unknown, indent?: { prefix: string; indent: string }): string {
  let s = indent ? JSON.stringify(v, null, indent.indent) : JSON.stringify(v);
  if (indent) s = s.split('\n').join('\n' + indent.prefix);
  return s.replace(/[<>&\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}
