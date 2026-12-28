/**
 * The drawings on the side bar's app-icon tiles (/lab/sidebar), made for Opus at 18px: solid shapes with room cut out of
 * them, so they hold at that size where a line icon would thin out. Preview and local builds only. In 24ths; classes as in
 * nav-icons.ts (`sol` solid, `ln` a line, `cut` the tile showing through).
 *   world     the Opus Earth: tilted on its axis, a meridian and the equator, its poles just showing
 *   sounds    a note whose head is a record
 *   sessions  two voices meeting in one waveform
 */
import type { IconKey } from './nav-icons';
export const TILE_ART: Partial<Record<IconKey, string>> = {
  home: '<path class="sol" fill-rule="evenodd" d="M10.55 3.55a2.3 2.3 0 0 1 2.9 0l6 4.85c.65.52 1.05 1.3 1.05 2.15v7.2c0 1.8-1.25 3-3.1 3H15.6a1 1 0 0 1-1-1v-3.1c0-1.45-1-2.4-2.6-2.4s-2.6.95-2.6 2.4v3.1a1 1 0 0 1-1 1H6.6c-1.85 0-3.1-1.2-3.1-3v-7.2c0-.85.4-1.63 1.05-2.15z"/>',
  search: '<circle class="ln" cx="10.6" cy="10.6" r="6.1"/><path class="ln" d="m15.2 15.2 4.9 4.9"/>',
  world: '<g transform="rotate(21 12 12)"><path class="ln" d="M12 1.9v1.6M12 20.5v1.6"/><circle class="sol" cx="12" cy="12" r="8.7"/><ellipse class="cut" cx="12" cy="12" rx="3.7" ry="8.6"/><path class="cut" d="M3.4 12h17.2"/></g>',
  sounds: '<path class="ln" d="M13.4 16.2V4.1c.5 2.7 2.4 3.5 4.1 4.6 1.6 1 2.2 2.5 1.5 4.5"/><circle class="sol" cx="8.8" cy="16.2" r="5.3"/><circle class="cut" cx="8.8" cy="16.2" r="1.35"/>',
  sessions: '<path class="ln" d="M3.6 10v4M7.8 5.6v12.8M12 9v6M16.200 3.600v16.800M20.400 9.400v5.200"/>',
  messages: '<path class="sol" d="M12 3.6c5.300 0 9.200 3.300 9.200 7.900s-3.900 7.900-9.200 7.900c-.9 0-1.750-.1-2.550-.27-1.150.9-2.700 1.500-4.600 1.600-.6.03-.9-.65-.5-1.100.7-.8 1.050-1.600 1.050-2.500C3.800 15.700 2.800 13.700 2.800 11.500c0-4.600 3.900-7.900 9.200-7.900z"/>',
  bell: '<path class="sol" d="M12 2.8c-3.700 0-6.100 2.400-6.100 5.800v2.700c0 1-.3 1.900-.85 2.650l-.95 1.300c-.85 1.200-.05 2.750 1.400 2.750h13c1.450 0 2.250-1.550 1.400-2.750l-.95-1.300a4.400 4.400 0 0 1-.85-2.650V8.600c0-3.400-2.400-5.800-6.100-5.800z"/><path class="ln" d="M10 21h4"/>',
};
