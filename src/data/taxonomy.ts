/**
 * The creative taxonomy: the one source of truth for disciplines and specialties (Bogo 2026-12-19, "Universal creative
 * platform expansion"). Everything else (pickers, filters, search aliases, profile layouts, proof rules, onboarding)
 * reads from here; src/data/specialties.ts re-exports it under the names the app already used.
 *
 * Rules
 * - Ids are stable and stored in the database (profiles.primary_specialty, profile_specialties.specialty) and URLs.
 *   Never rename or remove an id; change the label. The 28 ids that existed before this file are kept as they were.
 * - Each specialty has ONE home discipline (where a picker lists it) and may belong to others (`also`), so it is
 *   never shown twice. Search covers every word in `words`.
 * - `parent` puts a narrower role in a family ("Concert Photographer" is a Photographer): filters and proof rules
 *   treat a child like its parent.
 * - `core` specialties are shown first in their discipline; the rest sit behind "More".
 * - A specialty is professional identity only. It never grants a permission, a badge or a tier.
 */

/** How a profile presents its work (src/lib/profile-layout.ts). */
export type Layout = 'audio' | 'visual' | 'fashion' | 'beauty' | 'video' | 'performance' | 'professional' | 'writing' | 'tech';

export interface Discipline { id: string; label: string; layout: Layout; blurb: string }

export const DISCIPLINES = [
  { id: 'music', label: 'Music', layout: 'audio', blurb: 'Artists, producers, writers and players' },
  { id: 'audio', label: 'Audio and sound', layout: 'audio', blurb: 'Engineers and sound designers' },
  { id: 'design', label: 'Design', layout: 'visual', blurb: 'Graphic, brand, motion and digital design' },
  { id: 'fashion', label: 'Fashion', layout: 'fashion', blurb: 'Designers, stylists and makers' },
  { id: 'beauty', label: 'Beauty', layout: 'beauty', blurb: 'Makeup, hair, nails and grooming' },
  { id: 'photo', label: 'Photography', layout: 'visual', blurb: 'Photographers and retouchers' },
  { id: 'film', label: 'Film and video', layout: 'video', blurb: 'Directors, camera, editing and animation' },
  { id: 'art', label: 'Art', layout: 'visual', blurb: 'Painters, illustrators and visual artists' },
  { id: 'performance', label: 'Performance', layout: 'performance', blurb: 'Models, actors and dancers' },
  { id: 'direction', label: 'Creative direction', layout: 'professional', blurb: 'Creative and art directors, producers' },
  { id: 'writing', label: 'Writing', layout: 'writing', blurb: 'Writers, poets, journalists and editors' },
  { id: 'content', label: 'Media and content', layout: 'video', blurb: 'Creators, hosts and curators' },
  { id: 'business', label: 'Business', layout: 'professional', blurb: 'Managers, A&R, marketing and labels' },
  { id: 'events', label: 'Events and live', layout: 'professional', blurb: 'Promoters, stage and live production' },
  { id: 'tech', label: 'Technology', layout: 'tech', blurb: 'Developers and interactive designers' },
  { id: 'spaces', label: 'Spaces and objects', layout: 'visual', blurb: 'Architecture, interiors and products' },
  { id: 'other', label: 'Other', layout: 'visual', blurb: 'Something else' },
] as const satisfies readonly Discipline[];

export type DisciplineId = (typeof DISCIPLINES)[number]['id'];

interface Opt { core?: 1; parent?: string; also?: DisciplineId[]; words?: string[]; layout?: Layout; plural?: string; blurb?: string }
type Row = readonly [id: string, label: string, opt?: Opt];

// Each block is one home discipline. Core roles come first in each.
const ROWS: Record<DisciplineId, readonly Row[]> = {
  music: [
    ['recording-artist', 'Recording Artist', { core: 1, words: ['artist', 'musician', 'performer'], blurb: 'Artists, rappers and performers releasing original work.' }],
    ['vocalist', 'Vocalist', { core: 1, words: ['singer', 'vocals'], blurb: 'Lead, session and background vocalists.' }],
    ['songwriter', 'Songwriter', { core: 1, words: ['writer', 'topliner'], blurb: 'Writers and topliners behind the songs people remember.' }],
    ['producer', 'Music Producer', { core: 1, words: ['producer', 'prod', 'beats'], blurb: 'Producers and beatmakers shaping the sound from the ground up.' }],
    ['dj', 'DJ', { core: 1, plural: 'DJs', words: ['deejay', 'selector'], blurb: 'Club, radio and touring DJs.' }],
    ['instrumentalist', 'Instrumentalist', { core: 1, words: ['musician', 'player', 'session'], blurb: 'Session and touring players on every instrument.' }],
    ['composer', 'Composer', { core: 1, words: ['score', 'scoring'], blurb: 'Composers for records, film, games and media.' }],
    ['rapper', 'Rapper', { parent: 'recording-artist', words: ['mc', 'emcee', 'hip hop'] }],
    ['singer', 'Singer', { parent: 'vocalist' }],
    ['singer-songwriter', 'Singer-Songwriter', { parent: 'songwriter' }],
    ['lyricist', 'Lyricist', { parent: 'songwriter', words: ['lyrics'] }],
    ['beatmaker', 'Beatmaker', { parent: 'producer', words: ['beats', 'beat maker'] }],
    ['executive-producer', 'Executive Producer', { also: ['film'], words: ['ep', 'exec'] }],
    ['vocal-producer', 'Vocal Producer', { parent: 'producer' }],
    ['remixer', 'Remixer', { parent: 'producer', words: ['remix'] }],
    ['sample-maker', 'Sample Maker', { parent: 'producer', words: ['samples', 'sample pack'] }],
    ['loop-maker', 'Loop Maker', { parent: 'producer', words: ['loops'] }],
    ['turntablist', 'Turntablist', { parent: 'dj', words: ['scratch'] }],
    ['multi-instrumentalist', 'Multi-Instrumentalist', { parent: 'instrumentalist' }],
    ['session-musician', 'Session Musician', { parent: 'instrumentalist', words: ['session player'] }],
    ['pianist', 'Pianist', { parent: 'instrumentalist', words: ['piano'] }],
    ['keyboardist', 'Keyboardist', { parent: 'instrumentalist', words: ['keys', 'synth'] }],
    ['guitarist', 'Guitarist', { parent: 'instrumentalist', words: ['guitar'] }],
    ['bassist', 'Bassist', { parent: 'instrumentalist', words: ['bass'] }],
    ['drummer', 'Drummer', { parent: 'instrumentalist', words: ['drums'] }],
    ['percussionist', 'Percussionist', { parent: 'instrumentalist', words: ['percussion'] }],
    ['violinist', 'Violinist', { parent: 'instrumentalist', words: ['violin', 'strings'] }],
    ['cellist', 'Cellist', { parent: 'instrumentalist', words: ['cello', 'strings'] }],
    ['saxophonist', 'Saxophonist', { parent: 'instrumentalist', words: ['sax', 'saxophone'] }],
    ['brass-musician', 'Brass Musician', { parent: 'instrumentalist', words: ['trumpet', 'trombone', 'horns'] }],
    ['orchestral-musician', 'Orchestral Musician', { parent: 'instrumentalist', words: ['orchestra'] }],
    ['background-vocalist', 'Background Vocalist', { parent: 'vocalist', words: ['bgv', 'backing vocals'] }],
    ['arranger', 'Arranger', { words: ['arrangement', 'music arranger'], blurb: 'Arrangers for strings, horns, choirs and bands.' }],
    ['vocal-arranger', 'Vocal Arranger', { parent: 'arranger' }],
    ['music-director', 'Music Director', { words: ['md', 'musical director'] }],
    ['conductor', 'Conductor', { parent: 'music-director' }],
    ['choir-director', 'Choir Director', { parent: 'music-director', words: ['choir', 'gospel'] }],
    ['film-composer', 'Film Composer', { parent: 'composer', also: ['film'], words: ['score'] }],
    ['game-composer', 'Game Composer', { parent: 'composer', also: ['tech'], words: ['video game music'] }],
  ],
  audio: [
    ['audio-engineer', 'Audio Engineer', { core: 1, words: ['engineer', 'sound engineer'], blurb: 'Recording engineers who capture the performance.' }],
    ['mixing-engineer', 'Mixing Engineer', { core: 1, words: ['mix engineer', 'mixer', 'mixing'], blurb: 'Engineers who balance and shape the final mix.' }],
    ['mastering-engineer', 'Mastering Engineer', { core: 1, words: ['mastering'], blurb: 'The last ears before release.' }],
    ['recording-engineer', 'Recording Engineer', { core: 1, parent: 'audio-engineer', words: ['tracking'] }],
    ['sound-designer', 'Sound Designer', { core: 1, words: ['sound design', 'sfx'] }],
    ['live-sound-engineer', 'Live Sound Engineer', { core: 1, parent: 'audio-engineer', also: ['events'], words: ['foh', 'monitor engineer'] }],
    ['tracking-engineer', 'Tracking Engineer', { parent: 'audio-engineer' }],
    ['studio-engineer', 'Studio Engineer', { parent: 'audio-engineer' }],
    ['audio-editor', 'Audio Editor', { words: ['editing'] }],
    ['dialogue-editor', 'Dialogue Editor', { parent: 'audio-editor', also: ['film'] }],
    ['podcast-engineer', 'Podcast Engineer', { parent: 'audio-engineer', words: ['podcast'] }],
    ['broadcast-engineer', 'Broadcast Engineer', { parent: 'audio-engineer', words: ['radio'] }],
    ['foley-artist', 'Foley Artist', { parent: 'sound-designer', also: ['film'] }],
    ['sound-technician', 'Sound Technician', { parent: 'audio-engineer' }],
    ['acoustician', 'Acoustician', { words: ['acoustics', 'studio design'] }],
    ['audio-programmer', 'Audio Programmer', { also: ['tech'] }],
    ['audio-restoration', 'Audio Restoration Specialist', { parent: 'audio-editor', words: ['restoration'] }],
    ['immersive-audio-engineer', 'Immersive Audio Engineer', { parent: 'mixing-engineer', words: ['atmos', 'dolby atmos', 'spatial'] }],
  ],
  design: [
    ['graphic-designer', 'Graphic Designer', { core: 1, words: ['gfx', 'graphics', 'graphic design', 'flyer', 'design'], blurb: 'Cover art, flyers, logos and GFX.' }],
    ['album-cover-designer', 'Album Cover Designer', { core: 1, parent: 'graphic-designer', words: ['cover art', 'album art', 'artwork', 'cover artist'] }],
    ['brand-designer', 'Brand Designer', { core: 1, parent: 'graphic-designer', words: ['branding', 'brand identity', 'identity designer'] }],
    ['motion-designer', 'Motion Designer', { core: 1, also: ['film'], words: ['motion graphics', 'animation', 'visualizer'], blurb: 'Animators, visualizers and motion graphics.' }],
    ['3d-artist', '3D Artist', { core: 1, words: ['3d', '3d designer', 'cgi', 'render', 'blender'] }],
    ['designer', 'Designer', { core: 1, words: ['design'], blurb: 'Brand, product, interior, set and other design.' }],
    ['gfx-artist', 'GFX Artist', { parent: 'graphic-designer', words: ['gfx'] }],
    ['digital-designer', 'Digital Designer', { parent: 'graphic-designer' }],
    ['visual-designer', 'Visual Designer', { parent: 'graphic-designer' }],
    ['logo-designer', 'Logo Designer', { parent: 'brand-designer', words: ['logo', 'logos'] }],
    ['merch-designer', 'Merchandise Designer', { parent: 'graphic-designer', words: ['merch', 'merchandise'] }],
    ['packaging-designer', 'Packaging Designer', { parent: 'graphic-designer' }],
    ['editorial-designer', 'Editorial Designer', { parent: 'graphic-designer', words: ['magazine', 'layout'] }],
    ['print-designer', 'Print Designer', { parent: 'graphic-designer', words: ['print'] }],
    ['poster-designer', 'Poster Designer', { parent: 'graphic-designer', words: ['poster', 'flyer'] }],
    ['type-designer', 'Type Designer', { parent: 'graphic-designer', words: ['typography', 'fonts', 'typeface'] }],
    ['motion-graphics-artist', 'Motion Graphics Artist', { parent: 'motion-designer' }],
    ['cgi-artist', 'CGI Artist', { parent: '3d-artist', words: ['cgi'] }],
    ['multimedia-designer', 'Multimedia Designer', { parent: 'designer' }],
    ['ui-ux-designer', 'UI/UX Designer', { also: ['tech'], words: ['ui', 'ux', 'ui designer', 'ux designer', 'interface'] }],
    ['web-designer', 'Web Designer', { also: ['tech'], words: ['websites'] }],
    ['product-designer', 'Product Designer', { also: ['tech', 'spaces'] }],
  ],
  fashion: [
    ['fashion-designer', 'Fashion Designer', { core: 1, words: ['fashion', 'clothing designer', 'apparel designer', 'design'], blurb: 'Clothing, accessories and custom pieces.' }],
    ['stylist', 'Stylist', { core: 1, words: ['fashion stylist', 'styling', 'wardrobe'], blurb: 'Wardrobe and creative styling for shoots, stages and videos.' }],
    ['streetwear-designer', 'Streetwear Designer', { core: 1, parent: 'fashion-designer', words: ['streetwear', 'clothing brand'] }],
    ['costume-designer', 'Costume Designer', { core: 1, parent: 'fashion-designer', also: ['film'], words: ['costumes'] }],
    ['tailor', 'Tailor', { core: 1, words: ['alterations', 'bespoke'] }],
    ['jewelry-designer', 'Jewelry Designer', { core: 1, words: ['jewellery', 'jewelry'] }],
    ['wardrobe-stylist', 'Wardrobe Stylist', { parent: 'stylist' }],
    ['personal-stylist', 'Personal Stylist', { parent: 'stylist' }],
    ['creative-stylist', 'Creative Stylist', { parent: 'stylist' }],
    ['textile-designer', 'Textile Designer', { parent: 'fashion-designer', words: ['textiles', 'fabric'] }],
    ['seamstress', 'Seamstress', { parent: 'tailor', plural: 'Seamstresses', words: ['sewing'] }],
    ['pattern-maker', 'Pattern Maker', { parent: 'tailor', words: ['patterns'] }],
    ['garment-constructor', 'Garment Constructor', { parent: 'tailor' }],
    ['fashion-illustrator', 'Fashion Illustrator', { also: ['art'] }],
    ['footwear-designer', 'Footwear Designer', { parent: 'fashion-designer', words: ['shoes'] }],
    ['sneaker-designer', 'Sneaker Designer', { parent: 'footwear-designer', words: ['sneakers', 'custom sneakers'] }],
    ['accessories-designer', 'Accessories Designer', { parent: 'fashion-designer', words: ['bags', 'hats'] }],
    ['fashion-creative-director', 'Fashion Creative Director', { parent: 'creative-director', also: ['direction'] }],
    ['fashion-brand-owner', 'Fashion Brand Owner', { words: ['clothing brand', 'brand owner'] }],
    ['fashion-consultant', 'Fashion Consultant', { parent: 'stylist' }],
  ],
  beauty: [
    ['makeup-artist', 'Makeup Artist', { core: 1, words: ['mua', 'makeup', 'make up', 'beauty'], blurb: 'Beauty, editorial and special-effects makeup.' }],
    ['hairstylist', 'Hairstylist', { core: 1, words: ['hair', 'hair stylist', 'beauty'], blurb: 'Hair for shoots, stages, sets and everyday.' }],
    ['barber', 'Barber', { core: 1, words: ['cuts', 'fades', 'grooming'] }],
    ['braider', 'Braider', { core: 1, parent: 'hairstylist', words: ['braids', 'locs'] }],
    ['nail-artist', 'Nail Artist', { core: 1, words: ['nails', 'nail tech'] }],
    ['editorial-makeup-artist', 'Editorial Makeup Artist', { parent: 'makeup-artist', words: ['editorial'] }],
    ['celebrity-makeup-artist', 'Celebrity Makeup Artist', { parent: 'makeup-artist' }],
    ['sfx-makeup-artist', 'Special Effects Makeup Artist', { parent: 'makeup-artist', also: ['film'], words: ['sfx', 'sfx makeup', 'prosthetics'] }],
    ['hair-colorist', 'Hair Colorist', { parent: 'hairstylist', words: ['color', 'colour'] }],
    ['wig-designer', 'Wig Designer', { parent: 'hairstylist', words: ['wigs', 'units'] }],
    ['nail-technician', 'Nail Technician', { parent: 'nail-artist' }],
    ['lash-artist', 'Lash Artist', { words: ['lashes', 'lash tech'] }],
    ['brow-artist', 'Brow Artist', { words: ['brows'] }],
    ['grooming-artist', 'Grooming Artist', { parent: 'barber', words: ['grooming'] }],
    ['body-painter', 'Body Painter', { also: ['art'], words: ['body paint'] }],
    ['beauty-creative-director', 'Beauty Creative Director', { parent: 'creative-director', also: ['direction'] }],
  ],
  photo: [
    ['photographer', 'Photographer', { core: 1, words: ['photo', 'photos', 'photography', 'photog'], blurb: 'Portrait, fashion, cover art and live photographers.' }],
    ['music-photographer', 'Music Photographer', { core: 1, parent: 'photographer', words: ['press photos', 'artist photos'] }],
    ['concert-photographer', 'Concert Photographer', { core: 1, parent: 'photographer', also: ['events'], words: ['live photography', 'concerts'] }],
    ['portrait-photographer', 'Portrait Photographer', { core: 1, parent: 'photographer', words: ['portraits', 'headshots'] }],
    ['fashion-photographer', 'Fashion Photographer', { core: 1, parent: 'photographer', also: ['fashion'], words: ['lookbook'] }],
    ['retoucher', 'Retoucher', { core: 1, words: ['retouching', 'photo editing'] }],
    ['tour-photographer', 'Tour Photographer', { parent: 'photographer', also: ['events'], words: ['tour'] }],
    ['editorial-photographer', 'Editorial Photographer', { parent: 'photographer' }],
    ['commercial-photographer', 'Commercial Photographer', { parent: 'photographer' }],
    ['product-photographer', 'Product Photographer', { parent: 'photographer' }],
    ['film-photographer', 'Film Photographer', { parent: 'photographer', words: ['35mm', 'analog', 'analog photographer'] }],
    ['event-photographer', 'Event Photographer', { parent: 'photographer', also: ['events'] }],
    ['documentary-photographer', 'Documentary Photographer', { parent: 'photographer' }],
    ['lifestyle-photographer', 'Lifestyle Photographer', { parent: 'photographer' }],
    ['street-photographer', 'Street Photographer', { parent: 'photographer' }],
    ['fine-art-photographer', 'Fine Art Photographer', { parent: 'photographer', also: ['art'] }],
    ['bts-photographer', 'Behind-the-Scenes Photographer', { parent: 'photographer', words: ['bts', 'behind the scenes'] }],
    ['photo-editor', 'Photo Editor', { parent: 'retoucher' }],
    ['color-retoucher', 'Color Retoucher', { parent: 'retoucher' }],
  ],
  film: [
    ['videographer', 'Videographer', { core: 1, words: ['video', 'videography', 'videos'], blurb: 'Directors, camera operators and music video crews.' }],
    ['director', 'Director', { core: 1, words: ['directing', 'filmmaker'] }],
    ['music-video-director', 'Music Video Director', { core: 1, parent: 'director', words: ['music videos', 'mv director', 'visuals'] }],
    ['cinematographer', 'Cinematographer', { core: 1, words: ['dop', 'dp', 'director of photography', 'camera'] }],
    ['video-editor', 'Video Editor', { core: 1, words: ['editor', 'editing', 'film editor'], blurb: 'Editors and colorists who finish the picture.' }],
    ['colorist', 'Colorist', { core: 1, words: ['color grading', 'grading', 'colourist'] }],
    ['animator', 'Animator', { core: 1, words: ['animation'] }],
    ['vfx-artist', 'VFX Artist', { core: 1, words: ['vfx', 'visual effects', 'visual effects artist'] }],
    ['filmmaker', 'Filmmaker', { parent: 'director', words: ['films'] }],
    ['film-director', 'Film Director', { parent: 'director' }],
    ['documentary-filmmaker', 'Documentary Filmmaker', { parent: 'director', words: ['documentary'] }],
    ['assistant-director', 'Assistant Director', { parent: 'director', words: ['ad', '1st ad'] }],
    ['creative-producer', 'Creative Producer', { also: ['direction'] }],
    ['film-producer', 'Film Producer', { words: ['producer'] }],
    ['director-of-photography', 'Director of Photography', { parent: 'cinematographer', words: ['dop', 'dp'] }],
    ['camera-operator', 'Camera Operator', { parent: 'cinematographer', words: ['camera op', 'cam op'] }],
    ['drone-operator', 'Drone Operator', { parent: 'videographer', words: ['drone', 'aerial'] }],
    ['film-editor', 'Film Editor', { parent: 'video-editor' }],
    ['2d-animator', '2D Animator', { parent: 'animator' }],
    ['3d-animator', '3D Animator', { parent: 'animator' }],
    ['stop-motion-animator', 'Stop Motion Animator', { parent: 'animator', words: ['stop motion'] }],
    ['vfx-supervisor', 'Visual Effects Supervisor', { parent: 'vfx-artist' }],
    ['compositor', 'Compositor', { parent: 'vfx-artist', words: ['compositing'] }],
    ['storyboard-artist', 'Storyboard Artist', { also: ['art'], words: ['storyboards'] }],
    ['production-designer', 'Production Designer', { also: ['direction'] }],
    ['set-designer', 'Set Designer', { parent: 'production-designer', also: ['direction', 'spaces'], words: ['sets'] }],
    ['lighting-designer', 'Lighting Designer', { also: ['events'], words: ['lighting'] }],
    ['gaffer', 'Gaffer', { parent: 'lighting-designer' }],
    ['grip', 'Grip', { words: ['key grip'] }],
    ['production-assistant', 'Production Assistant', { words: ['pa'] }],
    ['casting-director', 'Casting Director', { words: ['casting'] }],
  ],
  art: [
    ['visual-artist', 'Visual Artist', { core: 1, words: ['artist', 'art'], blurb: 'Painters, illustrators, sculptors and mixed-media artists.' }],
    ['illustrator', 'Illustrator', { core: 1, also: ['design'], words: ['illustration', 'drawing'] }],
    ['painter', 'Painter', { core: 1, parent: 'visual-artist', words: ['painting', 'paintings'] }],
    ['digital-artist', 'Digital Artist', { core: 1, parent: 'visual-artist', words: ['digital art'] }],
    ['tattoo-artist', 'Tattoo Artist', { core: 1, words: ['tattoos', 'tattoo'] }],
    ['muralist', 'Muralist', { core: 1, parent: 'visual-artist', words: ['murals'] }],
    ['fine-artist', 'Fine Artist', { parent: 'visual-artist' }],
    ['sculptor', 'Sculptor', { parent: 'visual-artist', words: ['sculpture'] }],
    ['digital-illustrator', 'Digital Illustrator', { parent: 'illustrator' }],
    ['concept-artist', 'Concept Artist', { parent: 'illustrator', words: ['concept art'] }],
    ['mixed-media-artist', 'Mixed Media Artist', { parent: 'visual-artist' }],
    ['collage-artist', 'Collage Artist', { parent: 'visual-artist', words: ['collage'] }],
    ['installation-artist', 'Installation Artist', { parent: 'visual-artist', also: ['spaces'], words: ['installation'] }],
    ['ceramic-artist', 'Ceramic Artist', { parent: 'visual-artist', words: ['ceramics', 'pottery'] }],
    ['graffiti-artist', 'Graffiti Artist', { parent: 'visual-artist', words: ['graffiti', 'street art'] }],
    ['printmaker', 'Printmaker', { parent: 'visual-artist', words: ['screen printing', 'prints'] }],
    ['calligrapher', 'Calligrapher', { words: ['lettering', 'calligraphy'] }],
    ['character-designer', 'Character Designer', { parent: 'illustrator', words: ['characters'] }],
    ['comic-artist', 'Comic Artist', { parent: 'illustrator', words: ['comics', 'manga'] }],
    ['environment-artist', 'Environment Artist', { parent: 'concept-artist', also: ['tech'] }],
    ['abstract-artist', 'Abstract Artist', { parent: 'visual-artist' }],
    ['performance-artist', 'Performance Artist', { also: ['performance'] }],
  ],
  performance: [
    ['model', 'Model', { core: 1, words: ['modeling', 'modelling'], blurb: 'Fashion, commercial and music video models.' }],
    ['actor', 'Actor', { core: 1, words: ['acting', 'actress'], blurb: 'Screen, stage and voice actors.' }],
    ['dancer', 'Dancer', { core: 1, words: ['dance'], blurb: 'Dancers and choreographers.' }],
    ['choreographer', 'Choreographer', { core: 1, words: ['choreography'] }],
    ['voice-actor', 'Voice Actor', { core: 1, parent: 'actor', words: ['voice over', 'voiceover', 'vo'] }],
    ['host', 'Host', { core: 1, also: ['content'], words: ['mc', 'presenter', 'emcee'] }],
    ['performer', 'Performer', {}],
    ['fashion-model', 'Fashion Model', { parent: 'model' }],
    ['commercial-model', 'Commercial Model', { parent: 'model' }],
    ['runway-model', 'Runway Model', { parent: 'model', words: ['runway'] }],
    ['backup-dancer', 'Backup Dancer', { parent: 'dancer' }],
    ['movement-director', 'Movement Director', { parent: 'choreographer' }],
    ['theatre-performer', 'Theatre Performer', { parent: 'actor', words: ['theater', 'stage'] }],
    ['comedian', 'Comedian', { words: ['comedy', 'stand up'] }],
    ['presenter', 'Presenter', { parent: 'host' }],
    ['entertainer', 'Entertainer', { parent: 'performer' }],
    ['stunt-performer', 'Stunt Performer', { parent: 'actor', words: ['stunts'] }],
  ],
  direction: [
    ['creative-director', 'Creative Director', { core: 1, words: ['cd', 'creative direction'] }],
    ['art-director', 'Art Director', { core: 1, words: ['art direction'] }],
    ['visual-director', 'Visual Director', { core: 1, parent: 'creative-director', words: ['visuals'] }],
    ['creative-strategist', 'Creative Strategist', { core: 1, words: ['strategy'] }],
    ['production-manager', 'Production Manager', { core: 1, words: ['production'] }],
    ['artistic-director', 'Artistic Director', { parent: 'creative-director' }],
    ['brand-director', 'Brand Director', { parent: 'creative-director' }],
    ['campaign-director', 'Campaign Director', { parent: 'creative-director', words: ['campaigns'] }],
    ['experience-designer', 'Experience Designer', {}],
    ['creative-consultant', 'Creative Consultant', { parent: 'creative-strategist', words: ['consulting'] }],
    ['project-manager', 'Project Manager', { parent: 'production-manager' }],
    ['concept-developer', 'Concept Developer', { parent: 'creative-director' }],
    ['stage-designer', 'Stage Designer', { also: ['events'], words: ['stage design'] }],
    ['prop-designer', 'Prop Designer', { parent: 'set-designer', words: ['props'] }],
    ['lighting-director', 'Lighting Director', { parent: 'lighting-designer' }],
    ['show-designer', 'Show Designer', { parent: 'stage-designer', also: ['events'] }],
  ],
  writing: [
    ['writer', 'Writer', { core: 1, words: ['writing'], blurb: 'Poets, screenwriters, journalists and authors.' }],
    ['author', 'Author', { core: 1, parent: 'writer', words: ['books', 'novelist'] }],
    ['poet', 'Poet', { core: 1, parent: 'writer', words: ['poetry', 'spoken word'] }],
    ['journalist', 'Journalist', { core: 1, words: ['press', 'reporter'] }],
    ['screenwriter', 'Screenwriter', { core: 1, also: ['film'], words: ['screenplay', 'scripts'] }],
    ['copywriter', 'Copywriter', { core: 1, words: ['copy', 'copywriting'] }],
    ['creative-writer', 'Creative Writer', { parent: 'writer' }],
    ['music-journalist', 'Music Journalist', { parent: 'journalist', words: ['music writer'] }],
    ['editor', 'Editor', { words: ['editing', 'editorial'] }],
    ['publisher', 'Publisher', { words: ['publishing', 'zine'] }],
    ['essayist', 'Essayist', { parent: 'writer' }],
    ['scriptwriter', 'Scriptwriter', { parent: 'screenwriter' }],
    ['ghostwriter', 'Ghostwriter', { parent: 'writer' }],
    ['storyteller', 'Storyteller', { parent: 'writer' }],
    ['critic', 'Critic', { parent: 'journalist', words: ['reviews'] }],
    ['blogger', 'Blogger', { parent: 'writer', words: ['blog'] }],
  ],
  content: [
    ['content-creator', 'Content Creator', { core: 1, words: ['creator', 'influencer', 'youtuber', 'tiktok'], blurb: 'Creators who make video, podcasts and social content.' }],
    ['podcaster', 'Podcaster', { core: 1, words: ['podcast'] }],
    ['streamer', 'Streamer', { core: 1, parent: 'content-creator', words: ['twitch', 'live streaming'] }],
    ['radio-host', 'Radio Host', { core: 1, parent: 'host', words: ['radio', 'dj'] }],
    ['curator', 'Curator', { core: 1, words: ['curation'] }],
    ['playlist-curator', 'Playlist Curator', { core: 1, parent: 'curator', words: ['playlists'] }],
    ['digital-creator', 'Digital Creator', { parent: 'content-creator' }],
    ['social-media-creator', 'Social Media Creator', { parent: 'content-creator', words: ['social media'] }],
    ['video-creator', 'Video Creator', { parent: 'content-creator', words: ['youtube'] }],
    ['short-form-creator', 'Short-Form Creator', { parent: 'content-creator', words: ['reels', 'shorts'] }],
    ['documentary-creator', 'Documentary Creator', { parent: 'content-creator' }],
    ['interviewer', 'Interviewer', { parent: 'host', words: ['interviews'] }],
    ['media-personality', 'Media Personality', { parent: 'host' }],
    ['broadcaster', 'Broadcaster', { parent: 'host' }],
    ['creative-educator', 'Creative Educator', { words: ['teacher', 'educator', 'lessons'] }],
    ['music-curator', 'Music Curator', { parent: 'curator' }],
  ],
  business: [
    ['artist-manager', 'Artist Manager', { core: 1, words: ['manager', 'management'] }],
    ['a-and-r', 'A&R', { core: 1, plural: 'A&Rs', words: ['a and r', 'anr', 'a&r', 'artists and repertoire'] }],
    ['publicist', 'Publicist', { core: 1, words: ['pr', 'public relations'] }],
    ['music-marketer', 'Music Marketer', { core: 1, words: ['marketing', 'rollout'] }],
    ['booking-agent', 'Booking Agent', { core: 1, words: ['booking', 'agent'] }],
    ['label-owner', 'Label Owner', { core: 1, words: ['label', 'record label'] }],
    ['talent-manager', 'Talent Manager', { parent: 'artist-manager' }],
    ['manager', 'Manager', { parent: 'artist-manager' }],
    ['pr-specialist', 'Public Relations Specialist', { parent: 'publicist' }],
    ['marketing-specialist', 'Marketing Specialist', { parent: 'music-marketer' }],
    ['digital-marketer', 'Digital Marketer', { parent: 'music-marketer' }],
    ['brand-strategist', 'Brand Strategist', { parent: 'creative-strategist' }],
    ['social-media-manager', 'Social Media Manager', { parent: 'music-marketer', words: ['smm', 'social media'] }],
    ['campaign-manager', 'Campaign Manager', { parent: 'music-marketer' }],
    ['talent-agent', 'Talent Agent', { parent: 'booking-agent' }],
    ['promoter', 'Promoter', { also: ['events'], words: ['promotion', 'promo'] }],
    ['tour-manager', 'Tour Manager', { also: ['events'], words: ['touring'] }],
    ['label-executive', 'Label Executive', { parent: 'label-owner' }],
    ['music-publisher', 'Music Publisher', { words: ['publishing'] }],
    ['distribution-specialist', 'Distribution Specialist', { words: ['distribution'] }],
    ['sync-licensing', 'Sync Licensing Specialist', { words: ['sync', 'licensing'] }],
    ['music-supervisor', 'Music Supervisor', { also: ['film'], words: ['sync'] }],
    ['artist-development', 'Artist Development Specialist', { words: ['artist development'] }],
    ['creative-entrepreneur', 'Creative Entrepreneur', { words: ['founder', 'entrepreneur'] }],
    ['brand-owner', 'Brand Owner', { parent: 'creative-entrepreneur' }],
  ],
  events: [
    ['event-organizer', 'Event Organizer', { core: 1, words: ['events', 'event planner'] }],
    ['concert-promoter', 'Concert Promoter', { core: 1, parent: 'promoter' }],
    ['stage-manager', 'Stage Manager', { core: 1 }],
    ['vj', 'VJ', { core: 1, plural: 'VJs', words: ['visuals', 'live visuals'] }],
    ['event-producer', 'Event Producer', { core: 1, parent: 'event-organizer' }],
    ['event-planner', 'Event Planner', { parent: 'event-organizer' }],
    ['event-coordinator', 'Event Coordinator', { parent: 'event-organizer' }],
    ['event-designer', 'Event Designer', { parent: 'event-organizer' }],
    ['festival-organizer', 'Festival Organizer', { parent: 'event-organizer', words: ['festival'] }],
    ['festival-director', 'Festival Director', { parent: 'festival-organizer' }],
    ['lighting-technician', 'Lighting Technician', { parent: 'lighting-designer' }],
    ['live-visual-artist', 'Live Visual Artist', { parent: 'vj' }],
    ['production-technician', 'Production Technician', { parent: 'stage-manager' }],
    ['tour-videographer', 'Tour Videographer', { parent: 'videographer', also: ['film'] }],
    ['venue-manager', 'Venue Manager', { words: ['venue'] }],
  ],
  tech: [
    ['developer', 'Developer', { core: 1, words: ['dev', 'programmer', 'coder', 'engineer'] }],
    ['creative-technologist', 'Creative Technologist', { core: 1, words: ['creative coding'] }],
    ['game-developer', 'Game Developer', { core: 1, parent: 'developer', words: ['games', 'gamedev'] }],
    ['web-developer', 'Web Developer', { core: 1, parent: 'developer', words: ['websites', 'frontend'] }],
    ['app-developer', 'App Developer', { core: 1, parent: 'developer', words: ['apps', 'ios', 'android'] }],
    ['plugin-developer', 'Plugin Developer', { core: 1, parent: 'developer', words: ['vst', 'plugins', 'audio plugins'] }],
    ['software-engineer', 'Software Engineer', { parent: 'developer' }],
    ['game-designer', 'Game Designer', {}],
    ['creative-developer', 'Creative Developer', { parent: 'creative-technologist' }],
    ['technical-artist', 'Technical Artist', { parent: 'creative-technologist' }],
    ['interactive-designer', 'Interactive Designer', { words: ['interactive'] }],
    ['ar-designer', 'AR Designer', { parent: 'immersive-designer', words: ['ar', 'augmented reality', 'filters'] }],
    ['vr-designer', 'VR Designer', { parent: 'immersive-designer', words: ['vr', 'virtual reality'] }],
    ['immersive-designer', 'Immersive Experience Designer', { words: ['immersive', 'xr'] }],
    ['audio-software-developer', 'Audio Software Developer', { parent: 'developer', also: ['audio'] }],
    ['digital-experience-designer', 'Digital Experience Designer', { parent: 'interactive-designer' }],
  ],
  spaces: [
    ['architect', 'Architect', { core: 1, words: ['architecture'] }],
    ['interior-designer', 'Interior Designer', { core: 1, words: ['interiors', 'interior design'] }],
    ['industrial-designer', 'Industrial Designer', { core: 1, words: ['industrial design'] }],
    ['studio-designer', 'Studio Designer', { core: 1, words: ['studio build'] }],
    ['furniture-designer', 'Furniture Designer', { parent: 'industrial-designer', words: ['furniture'] }],
    ['spatial-designer', 'Spatial Designer', {}],
    ['exhibition-designer', 'Exhibition Designer', { parent: 'spatial-designer', words: ['exhibitions'] }],
    ['landscape-designer', 'Landscape Designer', {}],
    ['environmental-designer', 'Environmental Designer', { parent: 'spatial-designer' }],
    ['installation-designer', 'Installation Designer', { parent: 'spatial-designer' }],
    ['fabricator', 'Fabricator', { words: ['fabrication', 'builder', 'maker'] }],
    ['craft-artist', 'Craft Artist', { words: ['crafts', 'handmade', 'maker'] }],
  ],
  other: [
    ['creative', 'Other Creative', { core: 1, words: ['other', 'creative', 'multidisciplinary'], blurb: 'Every other kind of creative.' }],
  ],
};

export interface SpecialtyDef {
  id: string; label: string; plural: string; blurb: string;
  /** Home discipline first, then any others. */
  disciplines: DisciplineId[];
  parent: string | null; core: boolean; layout: Layout;
  /** Lower-case words search matches besides the label. */
  words: string[];
}

const pluralOf = (label: string) => (/(ss|sh|ch|x)$/i.test(label) ? label + 'es' : label + 's');

const build = () => {
  const out: SpecialtyDef[] = [];
  const byId = new Map<string, SpecialtyDef>();
  for (const d of DISCIPLINES) {
    for (const [id, label, o = {}] of ROWS[d.id]) {
      if (byId.has(id)) throw new Error('Duplicate specialty id: ' + id);
      const def: SpecialtyDef = {
        id, label, plural: o.plural ?? pluralOf(label), blurb: o.blurb ?? '',
        disciplines: [d.id, ...(o.also ?? []).filter((x) => x !== d.id)], parent: o.parent ?? null, core: !!o.core,
        layout: o.layout ?? d.layout, words: (o.words ?? []).map((w) => w.toLowerCase()),
      };
      out.push(def); byId.set(id, def);
    }
  }
  return { out, byId };
};
const built = build();

/** Every specialty, grouped by home discipline, core roles first within each. */
export const TAXONOMY: readonly SpecialtyDef[] = built.out;
export const SPECIALTY_BY_ID: ReadonlyMap<string, SpecialtyDef> = built.byId;
export const DISCIPLINE_BY_ID: ReadonlyMap<string, Discipline> = new Map(DISCIPLINES.map((d) => [d.id, d]));

/** The family root of a specialty ("concert-photographer" -> "photographer"). */
export function familyOf(id: string): string {
  let cur = SPECIALTY_BY_ID.get(id); const seen = new Set<string>();
  while (cur?.parent && SPECIALTY_BY_ID.has(cur.parent) && !seen.has(cur.id)) { seen.add(cur.id); cur = SPECIALTY_BY_ID.get(cur.parent); }
  return cur?.id ?? id;
}

/** Every specialty in a family, the root included (for filters: "Photographers" finds concert photographers too). */
export function familyMembers(root: string): string[] {
  return TAXONOMY.filter((s) => familyOf(s.id) === root || s.id === root).map((s) => s.id);
}

/** Specialties listed under a discipline: those whose home it is, then those that also belong to it. */
export function inDiscipline(d: string): SpecialtyDef[] {
  return TAXONOMY.filter((s) => s.disciplines.includes(d as DisciplineId)).sort((a, b) => Number(a.disciplines[0] !== d) - Number(b.disciplines[0] !== d) || Number(b.core) - Number(a.core));
}

/** The default presentation for a set of specialties: the primary's layout. */
export const layoutOf = (id: string | null | undefined): Layout => (id && SPECIALTY_BY_ID.get(id)?.layout) || 'visual';

/** Words normalised for matching: lower case, & spelled out, punctuation to spaces. */
export const normWords = (s: string) => s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Finds specialties for what someone typed. Exact label or word first, then prefix, then contains.
 * "gfx" -> Graphic Designer and GFX Artist; "mua" -> Makeup Artist; "artist" -> Recording Artist and Visual Artist.
 */
export function searchSpecialties(q: string, limit = 12): SpecialtyDef[] {
  const n = normWords(q);
  if (!n) return [];
  const scored: { s: SpecialtyDef; score: number }[] = [];
  for (const s of TAXONOMY) {
    const label = normWords(s.label), words = s.words.map(normWords);
    let score = 0;
    if (label === n) score = 100;
    else if (words.includes(n)) score = 90;
    else if (label.startsWith(n)) score = 70;
    else if (words.some((w) => w.startsWith(n))) score = 60;
    else if (label.split(' ').some((p) => p.startsWith(n))) score = 50;
    else if (label.includes(n) || words.some((w) => w.includes(n))) score = 30;
    if (!score) continue;
    if (s.core) score += 5;
    if (!s.parent) score += 3;
    scored.push({ s, score });
  }
  return scored.sort((a, b) => b.score - a.score || a.s.label.localeCompare(b.s.label)).slice(0, limit).map((x) => x.s);
}

/**
 * A role someone typed that is not on the list. Normalised, at most 40 characters; if it names a listed specialty
 * (by label or word) that id is returned instead, so "Mix engineer" never becomes a second Mixing Engineer.
 */
export function customRole(raw: unknown): { id: string } | { label: string } | null {
  const label = String(raw ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (label.length < 2) return null;
  const n = normWords(label);
  const hit = TAXONOMY.find((s) => normWords(s.label) === n || s.words.some((w) => normWords(w) === n && !TAXONOMY.some((o) => o !== s && o.words.some((x) => normWords(x) === n))));
  if (hit && hit.id !== 'creative') return { id: hit.id };
  return { label: label.replace(/\b([a-z])/g, (c) => c.toUpperCase()) };
}
