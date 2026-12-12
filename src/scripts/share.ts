/** The phone's share sheet when there is one, else the link is copied. Says which happened. */
export async function shareOrCopy(url: string, title = 'Opus'): Promise<'shared' | 'copied' | 'none'> {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title, url }); return 'shared'; } catch (e) { if ((e as Error)?.name === 'AbortError') return 'none'; }
  }
  try { await navigator.clipboard.writeText(url); return 'copied'; } catch { window.prompt('Copy this link', url); return 'none'; }
}
