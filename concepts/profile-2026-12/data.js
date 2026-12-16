// Profile exploration data. Concept pages only.
// REAL = read from Bogo's live profile on 2026-12-15 with his OK (read-only). Anything with ex: true is INVENTED
// to show a feature his profile does not use yet, and is tagged "Example" on screen.
window.OP_DATA = (function () {
  var SCENIC = [['Presonence', '4:08'], ['Neverland', '2:13'], ['Daydream', '3:18'], ['Amazing', '2:55'], ['Scenic Interlude', '2:52'],
    ['Draw the Line', '4:33'], ['Put It on Me', '4:13'], ['Waiting on You', '4:14'], ["I Think It's Over", '4:48']];

  var bogo = {
    id: 'bogo', name: 'Bogo', handle: 'bogo', address: 'opuscollect.net/bogo',
    role: 'Recording Artist', city: 'Birmingham, Alabama', cityName: 'Birmingham',
    bio: 'still becoming.',                                   // REAL, exactly as he wrote it
    verified: true, founder: true,
    photo: 'img/bogo-profile.jpg',                            // his own photographs (repo)
    photos: ['img/bogo-scenic.jpg', 'img/bogo-seated.jpg', 'img/bogo-standing.jpg', 'img/bogo-lookaway.jpg', 'img/bogo-denim.jpg', 'img/bogo-profile.jpg', 'img/scenic-room.jpg'],
    // colours measured from the images (scripts in the README): vivid = most saturated quarter, avg = whole image
    tone: { art: '#e56653', artSoft: '#d48282', photo: '#67555b', room: '#585186' },
    links: [                                                  // REAL
      { k: 'instagram', label: 'Instagram', handle: '@lenymbogo', url: 'https://instagram.com/lenymbogo' },
      { k: 'spotify', label: 'Spotify', handle: 'Bogo', url: 'https://open.spotify.com/artist/78Fu1wyS6a6eimw9KNKmMK' },
      { k: 'soundcloud', label: 'SoundCloud', handle: 'ballerbogo', url: 'https://soundcloud.com/ballerbogo' }
    ],
    specialties: ['Recording Artist', 'Producer', 'Songwriter', 'Vocalist', 'Audio Engineer', 'Photographer'],   // REAL (primary first)
    onOpus: 'December 2026',                                  // REAL (profile created 2026-12-14)
    since: null, genres: [],                                  // not set on his profile
    featured: 'scenic',
    releases: [                                               // REAL: titles, types, dates, his roles, links, Scenic's tracklist
      { id: 'scenic', title: 'Scenic', kind: 'Mixtape', year: 2026, date: 'October 26, 2026', cover: 'img/scenic-cover.jpg', glow: 'img/glow-scenic-cover.jpg', tone: '#e56653',
        tracks: SCENIC, length: '33 min', count: 9, label: 'Opus Collective', explicit: true, on: ['Spotify'],
        roles: ['Primary Artist', 'Co-Producer', 'Songwriter', 'Vocalist', 'Arranger', 'Recording Engineer', 'Mixing Engineer', 'Mastering Engineer', 'Executive Producer', 'Artwork'] },
      { id: 'amazing', title: 'Amazing', kind: 'Single', year: 2026, date: 'October 16, 2026', cover: 'img/amazing-cover.jpg', glow: 'img/glow-amazing-cover.jpg', tone: '#7a1f24',
        tracks: [['Amazing', '2:55']], length: '3 min', count: 1, label: 'Opus Collective', explicit: true, on: ['Spotify'], roles: ['Primary Artist'] },
      { id: 'ascend', title: 'Ascend', kind: 'Mixtape', year: 2022, date: 'November 18, 2022', cover: null, tone: '#3a3a3a',   // cover lives in production storage; not available to the concept
        tracks: [], length: '', count: 0, on: ['SoundCloud'], roles: ['Primary Artist', 'Vocalist', 'Arranger', 'Executive Producer', 'Artwork'] }
    ],
    credits: [],                                              // REAL: no credits on other people's releases yet
    highlights: [                                             // REAL: his one highlight (a YouTube live)
      { title: 'Morning Aux', kind: 'Video', source: 'YouTube', meta: 'Live', url: 'https://www.youtube.com/live/29JN6ZOXIrw', thumb: null }
    ],
    demos: [], collaborators: [], groups: [], connections: 0, mutual: [], availability: null, live: null, cities: ['Birmingham']
  };

  // What the same profile looks like once the newer features are in use. Every addition is ex: true.
  var full = JSON.parse(JSON.stringify(bogo));
  full.since = { v: 2019, ex: true };
  full.genres = [{ v: 'Hip-Hop', ex: true }, { v: 'R&B', ex: true }];
  full.demos = [
    { ex: true, title: 'Untitled 12', looking: 'Looking for a vocalist', len: '2:41', audience: 'Public', seed: 11, ver: 'Version 3' },
    { ex: true, title: 'Late Light', looking: 'Feedback', len: '3:07', audience: 'Connections only', seed: 23, ver: 'Version 1' },
    { ex: true, title: 'Voice memo, Dec 9', looking: '', len: '0:48', audience: 'Only me', seed: 37, ver: 'Version 1' }
  ];
  full.credits = [
    { ex: true, title: 'Porchlight', artist: 'Noa Calder', year: 2026, roles: ['Producer', 'Mixing Engineer'], standing: 'Confirmed' },
    { ex: true, title: 'Slow Tide', artist: 'Imani Cole', year: 2025, roles: ['Songwriter'], standing: 'Confirmed' },
    { ex: true, title: 'Red Clay Radio', artist: 'Dre Halston', year: 2025, roles: ['Recording Engineer'], standing: 'Self-reported' }
  ];
  full.highlights = full.highlights.concat([
    { ex: true, title: 'Scenic release night', kind: 'Photo', source: 'Photos', meta: 'October 2026', thumb: 'img/scenic-room.jpg' },
    { ex: true, title: 'Amazing', kind: 'Release', source: 'First Opus Collective release', meta: 'October 16, 2026', thumb: 'img/amazing-cover.jpg' }
  ]);
  full.collaborators = [
    { ex: true, name: 'Noa Calder', role: 'Vocalist', city: 'Atlanta', photo: 'img/ex-vocalist.jpg', works: 2 },
    { ex: true, name: 'Dre Halston', role: 'Producer', city: 'Birmingham', photo: 'img/ex-producer.jpg', works: 1 },
    { ex: true, name: 'Imani Cole', role: 'Songwriter', city: 'Nashville', photo: 'img/ex-songwriter.jpg', works: 1 },
    { ex: true, name: 'Theo Marsh', role: 'Mixing Engineer', city: 'London', photo: 'img/ex-mixing-engineer.jpg', works: 1 }
  ];
  full.groups = [{ ex: true, name: 'Opus Collective', kind: 'Collective', city: 'Birmingham', members: 12 }];
  full.connections = 48; full.connectionsEx = true;
  full.mutual = [{ name: 'Noa Calder', photo: 'img/ex-vocalist.jpg' }, { name: 'Dre Halston', photo: 'img/ex-producer.jpg' }];
  full.availability = { ex: true, status: 'Open to sessions', kinds: 'Remote and in person · Recording, Production', next: 'Tue 10:00 AM' };
  full.live = { ex: true, title: 'Scenic B-sides', kind: 'Remote Session', people: 3, faces: ['img/ex-vocalist.jpg', 'img/ex-producer.jpg'] };
  full.cities = ['Birmingham', 'Atlanta', 'Nashville', 'London'];

  // A creative with very little on their profile. Entirely invented, labelled as an example member.
  var limited = {
    id: 'limited', example: true, name: 'Tessa Lane', handle: 'tessalane', address: 'opuscollect.net/tessalane',
    role: 'Mixing Engineer', city: 'Nashville, Tennessee', cityName: 'Nashville', bio: '', verified: false, founder: false,
    photo: null, photos: [], tone: {}, links: [], specialties: ['Mixing Engineer'], onOpus: 'December 2026', since: null, genres: [],
    featured: null, releases: [],
    credits: [{ title: 'Paper Harbor', artist: 'June Avery', year: 2026, roles: ['Mixing Engineer'], standing: 'Self-reported' }],
    highlights: [], demos: [], collaborators: [], groups: [], connections: 0, mutual: [], availability: null, live: null, cities: ['Nashville']
  };

  return { real: bogo, full: full, limited: limited };
})();
