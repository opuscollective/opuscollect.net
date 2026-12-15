/**
 * Preview only, until Bogo decides (2026-12-15): is the brand statement drawn on the sign-in family?
 * `?say=off` leaves it out (a larger mark and "Sign in to Opus" carry the brand), `?say=on` brings it back;
 * the choice is remembered for the visit. Remove with the `?auth=` switch once he has chosen.
 */
export function sayOff(): boolean {
  let v = '';
  try {
    v = new URLSearchParams(location.search).get('say') || '';
    if (v) sessionStorage.setItem('opus.auth.say', v); else v = sessionStorage.getItem('opus.auth.say') || '';
  } catch { /* default: the statement is shown */ }
  return v === 'off';
}
