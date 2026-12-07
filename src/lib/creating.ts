/**
 * The words for how long someone has been at it (Bogo 2026-12-07: not "making music": Opus is for every creative,
 * and the line should make them feel seen). Working copy, his to change: every screen reads it from here.
 */
export const CREATING_ASK = 'When did you start creating?';
export const creatingSince = (year: number) => (year ? `Creating since ${year}` : '');
/** When they joined (Bogo 2026-12-07: "discovered Opus" over "Opus since"). `when` is "11.2026". */
export const discoveredOpus = (when: string) => (when ? `Discovered Opus ${when}` : '');
