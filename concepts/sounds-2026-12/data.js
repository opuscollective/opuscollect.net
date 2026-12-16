/* Opus Sound Library concept: example data. Every person and sound here is invented. */
(function () {
  var F = window.FACES || {}, A = window.ART || {};

  var TYPES = [
    { key: 'demo', label: 'Unfinished song', plural: 'Unfinished songs', group: 'Songs in progress', line: 'A song that is still becoming' },
    { key: 'verse', label: 'Open verse', plural: 'Open verses', group: 'Songs in progress', line: 'A song with space for someone' },
    { key: 'remix', label: 'Remix opportunity', plural: 'Remix opportunities', group: 'Songs in progress', line: 'Open for someone to flip' },
    { key: 'beat', label: 'Instrumental', plural: 'Instrumentals', group: 'Building blocks', line: 'A beat or a full backing track' },
    { key: 'melody', label: 'Melodic loop', plural: 'Melodic loops', group: 'Building blocks', line: 'A riff, chords or a hook that repeats' },
    { key: 'drums', label: 'Drum loop', plural: 'Drum loops', group: 'Building blocks', line: 'A groove that repeats' },
    { key: 'sample', label: 'Sample', plural: 'Samples', group: 'Building blocks', line: 'A moment to chop, flip or layer' },
    { key: 'oneshot', label: 'One-shot', plural: 'One-shots', group: 'Building blocks', line: 'A single hit or note' },
    { key: 'vocal', label: 'Vocal', plural: 'Vocals', group: 'Building blocks', line: 'A voice on its own' },
    { key: 'stem', label: 'Stems', plural: 'Stems', group: 'Building blocks', line: 'Separate parts of a song' },
    { key: 'pack', label: 'Sound pack', plural: 'Sound packs', group: 'Building blocks', line: 'Several sounds, one set' }
  ];
  var GROUPS = ['Songs in progress', 'Building blocks'];

  var PERMS = {
    preview: { label: 'Preview only', line: 'People can listen. Nothing else.', r: ['yes', 'no', 'no', 'no', 'no'], tag: '' },
    collab: { label: 'Collaboration required', line: 'People listen, then ask you before doing more.', r: ['yes', 'ask', 'ask', 'ask', 'ask'], tag: 'Ask first' },
    free: { label: 'Free download', line: 'Download and use it. Commercial release needs your OK.', r: ['yes', 'yes', 'yes', 'yes', 'ask'], tag: 'Free download' },
    attribution: { label: 'Free with credit', line: 'Same as free, with your name credited.', r: ['yes', 'yes', 'yes', 'yes', 'ask'], tag: 'Free with credit' }
  };
  var RIGHTS = ['Listen', 'Download', 'Use in your music', 'Release non-commercially', 'Release commercially'];
  var AUDIENCES = [
    { key: 'public', label: 'Public', line: 'Any member can find it and listen' },
    { key: 'connections', label: 'Connections only', line: 'Only people you are connected to' },
    { key: 'link', label: 'Private link', line: 'Anyone you send the link to, once signed in' },
    { key: 'only-me', label: 'Only me', line: 'Nobody else can see it' }
  ];

  var CITIES = ['Birmingham', 'Atlanta', 'London', 'Lagos', 'Toronto', 'Nashville', 'Los Angeles'];
  var STATE = { Birmingham: 'Birmingham, Alabama', Atlanta: 'Atlanta, Georgia', Nashville: 'Nashville, Tennessee', 'Los Angeles': 'Los Angeles, California' };

  function P(id, name, spec, city, genres, o) {
    o = o || {};
    return { id: id, handle: id, name: name, spec: spec, city: city, genres: genres, photo: o.photo || null, verified: !!o.verified, voice: o.voice || '', founder: !!o.founder, tagline: o.tagline || '' };
  }
  var PEOPLE = [
    P('bogo', 'Bogo', 'Recording Artist', 'Birmingham', ['Hip-hop', 'R&B'], { photo: A.bogo, verified: true, founder: true, tagline: 'still becoming.' }),
    P('maya', 'Maya Okafor', 'Vocalist', 'London', ['Soul', 'R&B'], { photo: F.vocalist, voice: 'Female vocals', verified: true }),
    P('dre', 'Dre Halston', 'Producer', 'Atlanta', ['Trap', 'Soul'], { photo: F.producer }),
    P('jules', 'Jules Mercer', 'DJ', 'Los Angeles', ['House'], { photo: F.dj }),
    P('ana', 'Ana Reyes', 'Recording Artist', 'Toronto', ['Pop', 'Indie'], { photo: F['recording-artist'] }),
    P('tessa', 'Tessa Lindqvist', 'Songwriter', 'Nashville', ['Gospel', 'Indie'], { photo: F.songwriter }),
    P('sam', 'Sam Adeyemi', 'Mixing Engineer', 'Lagos', ['Afrobeats', 'R&B'], { photo: F['mixing-engineer'], verified: true }),
    P('kofi', 'Kofi Mensah', 'Guitarist', 'Toronto', ['Jazz', 'Indie']),
    P('lena', 'Lena Park', 'Vocalist', 'London', ['Soul', 'Gospel'], { voice: 'Female vocals' }),
    P('marcus', 'Marcus Hale', 'Mixing Engineer', 'Atlanta', ['Hip-hop', 'Trap']),
    P('tomi', 'Tomi Bello', 'Producer', 'Lagos', ['Afrobeats']),
    P('elijah', 'Elijah Cole', 'Vocalist', 'Nashville', ['Gospel', 'Soul'], { voice: 'Male vocals' })
  ];
  var PBY = {}; PEOPLE.forEach(function (p) { PBY[p.id] = p; });
  PBY.dre.service = true; PBY.sam.service = true; PBY.marcus.service = true; PBY.kofi.service = true;

  var SOUNDS = [];
  function S(id, title, type, owner, bpm, key, genre, mood, inst, perm, o) {
    o = o || {};
    var s = {
      id: id, title: title, type: type, owner: owner, bpm: bpm, key: key, genre: genre, mood: mood, instrument: inst,
      permission: perm, audience: o.aud || 'public', art: o.art || null, gen: !!o.gen, looking: o.looking || [],
      packItems: o.items || null, remixOf: o.remixOf || null, age: o.age == null ? 5 : o.age, voice: o.voice || '',
      session: o.session || null, note: o.note || '', rec: o.rec || '', versions: o.versions || 0
    };
    var loop = type !== 'demo' && type !== 'verse' && type !== 'remix' && type !== 'oneshot';
    s.loop = type === 'melody' || type === 'drums' || type === 'beat' || type === 'sample' || type === 'stem' || type === 'vocal' || type === 'pack';
    var bars = (type === 'demo' || type === 'verse' || type === 'remix') ? 8 : (bpm && bpm <= 120 ? 2 : 4);
    s.bars = bars;
    s.durationSec = type === 'oneshot' ? 0.6 : (type === 'pack' ? 0 : Math.round(bars * 4 * 60 / bpm * 10) / 10);
    SOUNDS.push(s); return s;
  }
  var PRO = ['Vocals', 'Mixing'];
  S('scenic-ii-sketch', 'Scenic II sketch', 'demo', 'bogo', 84, 'A minor', 'Hip-hop', 'Dark', 'Keys', 'collab', { art: A.scenic, looking: PRO, age: 2, versions: 3, session: 'friday', note: 'First pass at the opening. Chorus is a hole on purpose.' });
  S('rough-mix-07', 'Rough mix 07', 'demo', 'bogo', 96, 'C major', 'R&B', 'Smooth', 'Keys', 'collab', { aud: 'only-me', looking: ['Mixing'], age: 1, versions: 1, gen: true });
  S('verse-2-is-yours', 'Verse 2 is yours', 'verse', 'bogo', 92, 'D minor', 'Hip-hop', 'Hard', 'Drums', 'collab', { looking: ['Vocals'], age: 4, versions: 2, gen: true, note: 'Hook is done. Second verse is empty.' });
  S('room-for-a-rapper', 'Room for a rapper', 'verse', 'tessa', 90, 'D minor', 'Hip-hop', 'Moody', 'Keys', 'collab', { looking: ['Vocals'], age: 3, versions: 2, gen: true });
  S('second-verse-your-turn', 'Second verse, your turn', 'verse', 'maya', 96, 'D minor', 'R&B', 'Warm', 'Vocals', 'collab', { looking: ['Vocals'], age: 6, versions: 1 });
  S('verse-for-the-quiet', 'Verse for the quiet', 'verse', 'maya', 78, 'F minor', 'Soul', 'Dreamy', 'Vocals', 'collab', { looking: ['Vocals'], age: 12, versions: 4, gen: true });
  S('porch-song', 'Porch song', 'demo', 'tessa', 72, 'G major', 'Gospel', 'Warm', 'Guitar', 'collab', { looking: ['Vocals', 'Strings'], age: 8, versions: 2, gen: true });
  S('glasshouse', 'Glasshouse', 'demo', 'ana', 110, 'F# minor', 'Pop', 'Dreamy', 'Synth', 'collab', { looking: ['Producer', 'Mixing'], age: 1, versions: 5, gen: true });
  S('after-hours', 'After hours', 'demo', 'tomi', 102, 'G minor', 'Afrobeats', 'Moody', 'Keys', 'collab', { looking: ['Vocals'], age: 9, versions: 2 });
  S('lagos-nights-remix', 'Lagos nights (open remix)', 'remix', 'tomi', 102, 'G minor', 'Afrobeats', 'Uplifting', 'Keys', 'collab', { looking: ['Remixers'], remixOf: 'lagos-nights', age: 10, versions: 1, gen: true });
  S('soft-reset', 'Soft reset', 'beat', 'dre', 88, 'D major', 'Soul', 'Warm', 'Keys', 'attribution', { age: 14, gen: true });
  S('concrete-garden', 'Concrete garden', 'beat', 'dre', 140, 'F# minor', 'Trap', 'Dark', 'Bass', 'free', { age: 3 });
  S('dusty-94', 'Dusty 94', 'drums', 'dre', 94, null, 'Hip-hop', 'Hard', 'Drums', 'free', { age: 20 });
  S('tight-shuffle', 'Tight shuffle', 'drums', 'dre', 100, null, 'R&B', 'Smooth', 'Drums', 'free', { age: 18 });
  S('concrete-pack', 'Concrete pack', 'pack', 'dre', null, null, 'Hip-hop', 'Hard', 'Drums', 'free', { items: ['dusty-94', 'tight-shuffle', 'concrete-garden', 'soft-reset'], age: 7, gen: true });
  S('lagos-nights', 'Lagos nights', 'beat', 'tomi', 102, 'G minor', 'Afrobeats', 'Uplifting', 'Keys', 'attribution', { age: 6 });
  S('log-drum-run', 'Log drum run', 'melody', 'tomi', 104, 'A minor', 'Afrobeats', 'Warm', 'Synth', 'free', { age: 11 });
  S('sunday-congas', 'Sunday congas', 'drums', 'tomi', 102, null, 'Afrobeats', 'Uplifting', 'Drums', 'free', { age: 16 });
  S('porch-light', 'Porch light', 'melody', 'bogo', 120, 'E minor', 'Indie', 'Warm', 'Guitar', 'attribution', { age: 5 });
  S('amber-keys', 'Amber keys', 'melody', 'bogo', 90, 'A major', 'Soul', 'Warm', 'Keys', 'preview', { aud: 'connections', age: 9, gen: true });
  S('nylon-sketch', 'Nylon sketch', 'melody', 'kofi', 118, 'G major', 'Jazz', 'Warm', 'Guitar', 'free', { age: 4 });
  S('blue-hour-strum', 'Blue hour strum', 'melody', 'kofi', 122, 'A minor', 'Indie', 'Moody', 'Guitar', 'attribution', { age: 2 });
  S('clean-arpeggio', 'Clean arpeggio', 'melody', 'kofi', 100, 'E major', 'Pop', 'Dreamy', 'Guitar', 'free', { age: 13 });
  S('smoke-room', 'Smoke room', 'sample', 'jules', 78, 'A# major', 'Jazz', 'Warm', 'Keys', 'free', { age: 8, gen: true });
  S('brush-and-bass', 'Brush and bass', 'sample', 'tomi', 90, 'D minor', 'Jazz', 'Smooth', 'Bass', 'attribution', { age: 15 });
  S('late-set-horns', 'Late set horns', 'sample', 'kofi', 84, 'G minor', 'Jazz', 'Moody', 'Brass', 'free', { age: 19, gen: true });
  S('four-on-the-floor', 'Four on the floor', 'drums', 'jules', 124, null, 'House', 'Hard', 'Drums', 'free', { age: 21 });
  S('warehouse-stab', 'Warehouse stab', 'melody', 'jules', 124, 'A minor', 'House', 'Dark', 'Synth', 'free', { age: 22 });
  S('warehouse-tools', 'Warehouse tools', 'pack', 'jules', null, null, 'House', 'Hard', 'Drums', 'free', { items: ['four-on-the-floor', 'warehouse-stab', 'kick-03', 'snare-11'], age: 12, gen: true });
  S('kick-03', 'Kick 03', 'oneshot', 'jules', null, null, 'House', 'Hard', 'Drums', 'free', { age: 30 });
  S('snare-11', 'Snare 11', 'oneshot', 'jules', null, null, 'House', 'Hard', 'Drums', 'free', { age: 30 });
  S('hat-open', 'Open hat', 'oneshot', 'jules', null, null, 'House', 'Smooth', 'Drums', 'free', { age: 29 });
  S('pluck-a3', 'Pluck A3', 'oneshot', 'kofi', null, 'A major', 'Indie', 'Warm', 'Guitar', 'free', { age: 24 });
  S('rhodes-c4', 'Rhodes C4', 'oneshot', 'tomi', null, 'C major', 'Soul', 'Dreamy', 'Keys', 'attribution', { age: 23 });
  S('low-808', 'Low 808', 'oneshot', 'tomi', null, 'F major', 'Trap', 'Dark', 'Bass', 'free', { age: 25 });
  S('ooh-stack', 'Ooh stack', 'vocal', 'lena', 90, 'F major', 'Soul', 'Dreamy', 'Vocals', 'attribution', { voice: 'Female vocals', age: 3 });
  S('hum-in-thirds', 'Hum in thirds', 'vocal', 'lena', 84, 'C major', 'Gospel', 'Warm', 'Vocals', 'attribution', { voice: 'Female vocals', age: 17 });
  S('glasshouse-stems', 'Glasshouse stems', 'stem', 'ana', 110, 'F# minor', 'Pop', 'Dreamy', 'Synth', 'collab', { age: 1, gen: true });
  var SBY = {}; SOUNDS.forEach(function (s) { SBY[s.id] = s; });

  var SESSIONS = [
    { id: 'late-night-writing', title: 'Late night writing', host: 'dre', city: 'Atlanta', remote: true, live: true, looking: 'Vocals', inn: 2, cap: 6, when: 'Live now', members: ['dre', 'bogo'], youIn: true },
    { id: 'friday', title: 'Friday 7 PM: Scenic II', host: 'bogo', city: 'Birmingham', remote: true, live: false, looking: 'Vocals, Mixing', inn: 1, cap: 4, when: 'Friday 7 PM', members: ['bogo'], youIn: true },
    { id: 'beat-tape-sunday', title: 'Beat tape Sunday', host: 'tomi', city: 'Lagos', remote: true, live: false, looking: 'Guitar', inn: 3, cap: 5, when: 'Sunday 4 PM', members: ['tomi', 'kofi', 'sam'] },
    { id: 'writing-room', title: 'Writing room', host: 'tessa', city: 'Nashville', remote: false, live: false, looking: 'Songwriters', inn: 2, cap: 6, when: 'Saturday 11 AM', members: ['tessa', 'elijah'] }
  ];
  var SERVICES = [
    { id: 'rough-mix', title: 'Rough mix, one song', person: 'marcus', cat: 'Mixing', price: 75, remote: true, city: 'Atlanta' },
    { id: 'vocal-mix', title: 'Vocal tuning and mix', person: 'sam', cat: 'Mixing', price: 90, remote: true, city: 'Lagos' },
    { id: 'full-mix', title: 'Full mix and master', person: 'marcus', cat: 'Mixing', price: 180, remote: true, city: 'Atlanta' },
    { id: 'custom-beat', title: 'Custom beat', person: 'dre', cat: 'Production', price: 150, remote: true, city: 'Atlanta' },
    { id: 'guitar-session', title: 'Guitar part for your song', person: 'kofi', cat: 'Guitar', price: 60, remote: true, city: 'Toronto' }
  ];
  var STUDIOS = [
    { id: 'dogwood', name: 'Dogwood Sound', city: 'Birmingham', open: true, line: 'Two rooms, live floor' },
    { id: 'blue-door', name: 'Blue Door Studio', city: 'Atlanta', open: false, line: 'Mix room and vocal booth' },
    { id: 'hollow-room', name: 'Hollow Room', city: 'London', open: false, line: 'Tracking room, analogue desk' }
  ];
  var GROUPS_D = [
    { id: 'southside-writers', name: 'Southside Writers', kind: 'Collective', city: 'Birmingham', members: ['bogo', 'tessa', 'dre'] },
    { id: 'the-night-shift', name: 'The Night Shift', kind: 'Band', city: 'London', members: ['maya', 'lena', 'kofi'] },
    { id: 'lagos-beat-club', name: 'Lagos Beat Club', kind: 'Collective', city: 'Lagos', members: ['tomi', 'sam', 'jules'] }
  ];
  var COLLECTIONS = [
    { id: 'scenic-ii-ideas', name: 'Scenic II ideas', items: ['dusty-94', 'porch-light', 'smoke-room', 'ooh-stack', 'late-set-horns', 'nylon-sketch'] },
    { id: 'drums-i-trust', name: 'Drums I trust', items: ['dusty-94', 'tight-shuffle', 'sunday-congas', 'four-on-the-floor'] },
    { id: 'for-fridays-session', name: "For Friday's session", items: ['concrete-garden', 'ooh-stack', 'brush-and-bass'] }
  ];
  var SAVED = ['dusty-94', 'smoke-room', 'ooh-stack', 'late-set-horns', 'nylon-sketch', 'tight-shuffle', 'sunday-congas', 'brush-and-bass', 'concrete-garden'];

  window.DATA = { TYPES: TYPES, GROUPS: GROUPS, PERMS: PERMS, RIGHTS: RIGHTS, AUDIENCES: AUDIENCES, CITIES: CITIES, STATE: STATE, PEOPLE: PEOPLE, PBY: PBY,
    SOUNDS: SOUNDS, SBY: SBY, SESSIONS: SESSIONS, SERVICES: SERVICES, STUDIOS: STUDIOS, GROUPS_D: GROUPS_D, COLLECTIONS: COLLECTIONS, SAVED: SAVED, ME: 'bogo',
    GENRES: ['Hip-hop', 'R&B', 'Afrobeats', 'Jazz', 'House', 'Pop', 'Soul', 'Trap', 'Gospel', 'Indie'],
    MOODS: ['Dark', 'Warm', 'Dreamy', 'Hard', 'Uplifting', 'Moody', 'Smooth'],
    INSTS: ['Guitar', 'Keys', 'Drums', 'Bass', 'Strings', 'Synth', 'Vocals', 'Brass'],
    SPECS: ['Producer', 'Vocalist', 'Songwriter', 'Mixing Engineer', 'DJ', 'Guitarist', 'Recording Artist'] };
})();
