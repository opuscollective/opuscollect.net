/**
 * The Opus Collective catalog: releases by Collective artists, shown on the v23 site and the homepage.
 * Artwork is the artists' own, published by Opus Collective. Use these only to present the Collective's catalog,
 * always with the title and artist, never as a member's Opus record (those come from the database).
 */
/** No address of its own: the catalog has no page (the old /releases now redirects to Explore Works, where it is shown). */
export interface CatalogItem { title: string; artist: string; cover: string }
export const CATALOG: CatalogItem[] = [
  { title: 'Scenic', artist: 'Bogo', cover: '/images/releases/card/scenic-900.jpg' },
  { title: 'Amazing', artist: 'Bogo', cover: '/images/releases/card/amazing-900.jpg' },
  { title: 'luciaism', artist: 'NUGGET!', cover: '/images/releases/card/luciaism-900.jpg' },
  { title: 'But I want you to know me', artist: 'Estephanie', cover: '/images/releases/but-i-want-you-to-know-me.jpg' },
  { title: 'Eternal Dream', artist: 'Natalie Chludz', cover: '/images/releases/eternal-dream.jpg' },
  { title: 'Old Me', artist: 'Exlines', cover: '/images/releases/old-me.jpg' },
  { title: '4x3', artist: 'jayx3 & 403gon', cover: '/images/releases/4x3.jpg' },
  { title: 'saving grace', artist: 'chrme.shwty & Natalie Chludz', cover: '/images/releases/saving-grace.jpg' },
];
