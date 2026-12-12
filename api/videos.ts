// Gathers the latest videos from a hand-picked list of kid-friendly art and craft
// YouTube channels, using each channel's public RSS feed. No API key needed.
// The CDN caches the result for a few hours, so YouTube is asked rarely.

type Channel = { handle: string; name: string; cat: string; id?: string }

// Curated, kid-safe channels. `cat` is the default category for that channel's videos.
const CHANNELS: Channel[] = [
  // All of these are "hands only" channels: you see the paper, pencil or craft,
  // not a presenter's face. Check new channels with ?probe= before adding them.
  { handle: 'JoNakashima', name: 'Jo Nakashima', cat: 'paper' },
  { handle: 'PaperKawaii', name: 'Paper Kawaii', cat: 'paper' },
  { handle: 'EasyPeasyandFun', name: 'Easy Peasy and Fun', cat: 'paper' },
  { handle: 'redtedart', name: 'Red Ted Art', cat: 'paper' },
  { handle: 'DrawSoCute', name: 'Draw So Cute', cat: 'drawing' },
  { handle: 'CuteEasyDrawings', name: 'Cute Easy Drawings', cat: 'drawing' },
  { handle: 'HooplakidzHowTo', name: 'HooplaKidz How To', cat: 'drawing' },
  { handle: 'howtodrawcute', name: 'How To Draw Cute', cat: 'drawing' },
  { handle: 'DrawCuteThings', name: 'Draw cute things', cat: 'drawing' },
  { handle: 'OrigamiStation', name: 'Origami Station', cat: 'paper' },
  { handle: 'EasyOrigamiTutorial', name: 'Easy Origami Tutorial', cat: 'paper' },
  { handle: 'PaperCraftsForKids', name: 'paper.handskids', cat: 'paper' },
  // Squishy makers: paper, tape and tissue squishies, filmed from above (hands only).
  { handle: 'fofi_craft3', name: 'Fofi', cat: 'squishy' },
  { handle: 'HerMillionCrafts', name: 'Her Million Crafts', cat: 'squishy' },
  { handle: 'pogeun_paper', name: 'Pogeun paper', cat: 'squishy' },
  { handle: 'kkapjjoo', name: 'KKAPJJOO', cat: 'squishy' },
  { handle: 'Theeasyart', name: 'The Easy Art', cat: 'squishy' },
  { handle: 'sonyaart22', name: 'Sonya Art 22', cat: 'squishy' },
  { handle: 'Tushuartandcraft', name: 'Tushu art & craft', cat: 'squishy' },
  { handle: 'Linitrinhdiy', name: 'Lini Trinh', cat: 'squishy' },
  { handle: 'CraftTis', name: 'CraftTis', cat: 'squishy' },
]

// Keywords that put a video into a category, matched against the title.
const CATEGORY_WORDS: Record<string, string[]> = {
  drawing: ['draw', 'drawing', 'sketch', 'doodle', 'cartoon', 'how to draw', 'directed drawing'],
  painting: ['paint', 'painting', 'watercolor', 'watercolour', 'acrylic', 'gouache', 'colour', 'color', 'pastel', 'crayon', 'marker'],
  paper: ['origami', 'paper', 'fold', 'card', 'pop up', 'pop-up', 'kirigami', 'bookmark', 'envelope', 'quilling', 'collage'],
  squishy: ['squishy', 'squishies', 'squish', 'fidget', 'needoh', 'nee doh', 'stress ball'],
  clay: ['clay', 'slime', 'play-doh', 'playdoh', 'playdough', 'dough', 'polymer', 'sculpt', 'air dry', 'salt dough'],
  recycled: ['recycle', 'recycled', 'cardboard', 'bottle', 'toilet roll', 'toilet paper roll', 'egg carton', 'upcycle', 'jar', 'tin can', 'paper plate', 'cereal box'],
  yarn: ['sew', 'sewing', 'knit', 'crochet', 'yarn', 'felt', 'pom pom', 'pompom', 'embroider', 'bracelet', 'bead', 'jewelry', 'jewellery', 'weave', 'weaving', 'string'],
  holiday: ['christmas', 'xmas', 'santa', 'reindeer', 'snowman', 'snowflake', 'ornament', 'holiday', 'winter', 'diwali', 'halloween', 'easter', 'valentine', 'new year', 'thanksgiving', 'hanukkah', 'advent', 'gingerbread', 'mother\'s day', 'father\'s day'],
}

// Anything matching these is left out, to keep the feed gentle.
const BLOCK_WORDS = ['scary', 'horror', 'creepy', 'prank', 'blood', 'kill', 'gun', 'weapon', 'knife', 'zombie', 'demon', 'fight', 'sexy', 'kiss', 'dating', 'boyfriend', 'girlfriend', 'giveaway', 'sponsor', 'live stream', 'livestream', 'podcast', 'vlog', 'q&a', 'storytime', 'drama', 'haul', 'unbox', 'small business', 'smallbusiness', 'my shop', 'shop small', 'life chat', 'mystery', 'art teacher', 'students',
  // Personality-led videos rather than how-to tutorials.
  'with me', 'flip through', 'flip-through', 'my first', 'i tried', 'trying', 'testing', 'challenge', 'react', ' vs ', 'battle', 'update', 'review', 'introducing', 'face reveal', 'tested', 'tested them', 'blind bag', 'blind box', 'rate this', 'packaging', 'trading', 'orders', 'day in the life', 'routine', 'behind the scenes', 'announcement', 'is here',
  // Long compilations invite binge watching.
  'collection', 'compilation', '1 hour', '60 minutes', 'non stop', 'nonstop']

const UA = 'Mozilla/5.0 (compatible; CraftyTube/1.0)'

async function get(url: string, ms = 8000): Promise<string | null> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), ms)
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Cookie: 'CONSENT=YES+1; SOCS=CAI' } })
    return r.ok ? await r.text() : null
  } catch {
    return null
  } finally {
    clearTimeout(t)
  }
}

// Channel ids rarely change; keep them for the life of the function instance.
const idCache = new Map<string, string>()

async function channelId(c: Channel): Promise<string | null> {
  if (c.id) return c.id
  const hit = idCache.get(c.handle)
  if (hit) return hit
  const html = await get(`https://www.youtube.com/@${c.handle}`)
  if (!html) return null
  const m =
    html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/) ||
    html.match(/"externalId":"(UC[\w-]{22})"/) ||
    html.match(/"channelId":"(UC[\w-]{22})"/)
  if (!m) return null
  idCache.set(c.handle, m[1])
  return m[1]
}

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))

const pick = (xml: string, re: RegExp) => {
  const m = xml.match(re)
  return m ? decode(m[1]).trim() : ''
}

export type Video = {
  id: string
  title: string
  channel: string
  published: string
  views: number
  seconds: number
  short: boolean
  cats: string[]
}

// The channel's Videos tab lists recent uploads with their length ("12:34").
// Returns videoId -> seconds for every video found on the page.
function videoDurations(html: string): Map<string, number> {
  const out = new Map<string, number>()
  const toSec = (t: string) => t.split(':').reduce((a, n) => a * 60 + Number(n), 0)
  // Older layout: videoRenderer { videoId, ..., lengthText: { simpleText: "12:34" } }
  for (const m of html.matchAll(/"videoRenderer":\{"videoId":"([\w-]{11})"[\s\S]{0,4000}?"lengthText":\{[^}]*?"simpleText":"(\d+(?::\d\d){1,2})"/g)) {
    if (!out.has(m[1])) out.set(m[1], toSec(m[2]))
  }
  // Newer layout: each lockupViewModel holds the thumbnail badge ("12:34") before its contentId,
  // so look inside one lockup at a time.
  for (const chunk of html.split('"lockupViewModel":').slice(1)) {
    const id = chunk.match(/"contentId":"([\w-]{11})"/)
    const len = chunk.match(/"text":"(\d+(?::\d\d){1,2})"/)
    if (id && len && !out.has(id[1]) && chunk.indexOf(len[0]) < chunk.indexOf(id[0])) out.set(id[1], toSec(len[1]))
  }
  return out
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

function categorize(title: string, fallback: string): string[] {
  const t = ` ${title.toLowerCase()} `
  const cats = Object.entries(CATEGORY_WORDS)
    .filter(([, words]) => words.some((w) => t.includes(w)))
    .map(([k]) => k)
    // "How to draw a squishy" is a drawing lesson, not a squishy to make.
    .filter((k, _, all) => !(k === 'squishy' && (all.includes('drawing') || fallback === 'drawing')))
  if (!cats.length || (cats.length === 1 && cats[0] === 'holiday')) cats.unshift(fallback)
  return [...new Set(cats)]
}

// "12K" / "1.2M" / "543" and "12 thousand views" / "1.2 million views" -> number
function parseViews(t: string): number {
  const m = t.replace(/,/g, '').match(/([\d.]+)\s*(K|M|B|thousand|million|billion)?/i)
  if (!m) return 0
  const mult: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, b: 1e9, billion: 1e9 }
  return Math.round(Number(m[1]) * (mult[(m[2] || '').toLowerCase()] || 1))
}

// "3 days ago" -> ISO date (approximate)
function fromAgo(t: string): string {
  const m = t.match(/(\d+)\s*(second|minute|hour|day|week|month|year)/i)
  if (!m) return ''
  const unit: Record<string, number> = { second: 1, minute: 60, hour: 3600, day: 86400, week: 604800, month: 2629800, year: 31557600 }
  return new Date(Date.now() - Number(m[1]) * unit[m[2].toLowerCase()] * 1000).toISOString()
}

const unescapeJson = (s: string) => {
  try {
    return JSON.parse(`"${s}"`) as string
  } catch {
    return s
  }
}

type Raw = { id: string; title: string; seconds: number; views: number; ago: string; short: boolean }

// Regular uploads from the Videos tab (title, length, views, "3 days ago").
function tabVideos(html: string): Raw[] {
  const out: Raw[] = []
  for (const chunk of html.split('"lockupViewModel":').slice(1)) {
    const id = chunk.match(/"contentId":"([\w-]{11})"/)
    const len = chunk.match(/"thumbnailBadgeViewModel":\{"text":"(\d+(?::\d\d){1,2})"/)
    const title = chunk.match(/"lockupMetadataViewModel":\{"title":\{"content":"((?:[^"\\]|\\.)*)"/)
    if (!id || !len || !title) continue
    const parts = [...chunk.matchAll(/"metadataParts":\[([\s\S]*?)\]\}/g)].map((m) => m[1]).join(' ')
    const contents = [...parts.matchAll(/"content":"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1])
    out.push({
      id: id[1],
      title: unescapeJson(title[1]),
      seconds: len[1].split(':').reduce((a, n) => a * 60 + Number(n), 0),
      views: parseViews(contents.find((c) => /\d/.test(c) && !/ago/.test(c)) || ''),
      ago: contents.find((c) => /ago/.test(c)) || '',
      short: false,
    })
  }
  return out
}

// Shorts from the Shorts tab ("Title, 10 thousand views - play Short").
function tabShorts(html: string): Raw[] {
  const out: Raw[] = []
  for (const chunk of html.split('"shortsLockupViewModel":').slice(1)) {
    const id = chunk.match(/"entityId":"shorts-shelf-item-([\w-]{11})"/)
    const label = chunk.match(/"accessibilityText":"((?:[^"\\]|\\.)*)"/)
    if (!id || !label) continue
    const text = unescapeJson(label[1]).replace(/\s*-\s*play Short$/i, '')
    const cut = text.lastIndexOf(', ')
    out.push({
      id: id[1],
      title: cut > 0 ? text.slice(0, cut) : text,
      seconds: 0,
      views: cut > 0 ? parseViews(text.slice(cut + 2)) : 0,
      ago: '',
      short: true,
    })
  }
  return out
}

// The channel's display name, read from its page (og:title, or the metadata block, or <title>).
function pageName(html: string): string {
  const m =
    html.match(/<meta property="og:title" content="([^"]*)"/) ||
    html.match(/"channelMetadataRenderer":\{"title":"((?:[^"\\]|\\.)*)"/) ||
    html.match(/<title>([^<]*?)(?: - YouTube)?<\/title>/)
  return m ? decode(unescapeJson(m[1])).trim() : ''
}

const PER_CHANNEL = { videos: 30, shorts: 24 }

async function channelVideos(c: Channel): Promise<Video[]> {
  const id = await channelId(c)
  if (!id) return []
  // RSS: exact dates and a check that this is the right channel.
  // Videos and Shorts tabs: many more uploads, with lengths.
  const [xml, vpage, spage] = await Promise.all([
    get(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`, 5000),
    get(`https://www.youtube.com/@${c.handle}/videos?hl=en`),
    get(`https://www.youtube.com/@${c.handle}/shorts?hl=en`),
  ])
  // YouTube's RSS feeds sometimes stop answering (Dec 2026 they returned nothing for every
  // channel and the app went blank), so the feed is a bonus: dates and names also come from the tabs.
  if (!vpage && !spage && !xml) return []
  // Safety check: the channel must be the one we expect, by name (from the feed, else the page).
  const author = norm(xml ? pick(xml.split('<entry>')[0], /<name>([\s\S]*?)<\/name>/) : pageName(vpage || spage || ''))
  const want = norm(c.name)
  if (author && !(author.includes(want) || want.includes(author))) return []
  // No name anywhere: at least make sure the page is the channel id we resolved.
  if (!author && !(vpage || spage || '').includes(id)) return []

  const dates = new Map<string, string>()
  for (const entry of (xml || '').split('<entry>').slice(1)) {
    dates.set(pick(entry, /<yt:videoId>([^<]+)<\/yt:videoId>/), pick(entry, /<published>([^<]+)<\/published>/))
  }
  const raws = [...tabVideos(vpage || '').slice(0, PER_CHANNEL.videos), ...tabShorts(spage || '').slice(0, PER_CHANNEL.shorts)]

  // Shorts have no date on the page: place them by their order (newest first) after the last known date.
  const known = [...dates.values(), ...raws.map((r) => (r.ago ? fromAgo(r.ago) : ''))].filter(Boolean).sort()
  const floor = known.length ? new Date(known[0]).getTime() : Date.now()
  let shortIndex = 0

  const out: Video[] = []
  for (const r of raws) {
    const lower = r.title.toLowerCase()
    if (BLOCK_WORDS.some((w) => lower.includes(w))) continue
    if (!r.short && r.seconds < 60) continue
    let published = dates.get(r.id) || (r.ago ? fromAgo(r.ago) : '')
    if (!published) published = new Date(floor - ++shortIndex * 3 * 86400000).toISOString()
    // Hashtags make titles noisy for kids; keep the words only.
    const clean = r.title.replace(/#[\p{L}\p{N}_]+/gu, '').replace(/\s{2,}/g, ' ').replace(/[\s|,]+$/, '').trim()
    out.push({ id: r.id, title: clean.length > 3 ? clean : `${c.cat === 'drawing' ? 'Drawing' : c.cat === 'squishy' ? 'Squishy' : 'Paper craft'} idea`, channel: c.name, published, views: r.views, seconds: r.seconds, short: r.short, cats: categorize(r.title, c.cat) })
  }
  return out
}

// Grown-up tool: /api/videos?probe=handleA,handleB shows what each handle resolves to,
// so new channels can be checked before they are added to CHANNELS.
async function probe(handles: string[]) {
  return Promise.all(
    handles.slice(0, 40).map(async (handle) => {
      const id = await channelId({ handle, name: handle, cat: 'paper' })
      if (!id) return { handle, id: null }
      const xml = (await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`)) || ''
      const author = pick(xml.split('<entry>')[0], /<name>([\s\S]*?)<\/name>/)
      const entries = xml.split('<entry>').slice(1)
      const titles = entries.slice(0, 8).map((e) => pick(e, /<title>([\s\S]*?)<\/title>/))
      const page = (await get(`https://www.youtube.com/@${handle}/videos?hl=en`)) || ''
      const durs = videoDurations(page)
      return { handle, id, author, pageName: pageName(page), titles, pageLen: page.length, durations: Object.fromEntries([...durs].slice(0, 4)) }
    }),
  )
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const layout = url.searchParams.get('layout')
  if (layout) {
    // Grown-up debug: a slice of one item on the Videos and Shorts tabs, to keep the parser in step with YouTube.
    const out: Record<string, string> = {}
    for (const tab of ['videos', 'shorts']) {
      const page = (await get(`https://www.youtube.com/@${layout}/${tab}?hl=en`)) || ''
      const key = tab === 'videos' ? '"lockupViewModel":' : '"shortsLockupViewModel":'
      const i = page.indexOf(key)
      out[tab] = i < 0 ? `not found (${page.length} bytes, reel=${page.indexOf('reelItemRenderer')})` : page.slice(i, i + 5000)
    }
    return new Response(JSON.stringify(out, null, 1), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
  }
  const search = url.searchParams.get('search')
  if (search) {
    // Grown-up tool: which channels post videos for a search, to find new channels to check with ?probe=.
    const page = (await get(`https://www.youtube.com/results?search_query=${encodeURIComponent(search)}&hl=en`)) || ''
    const hits: Record<string, { handle: string; name: string; titles: string[] }> = {}
    for (const chunk of page.split(/"(?:videoRenderer|reelItemRenderer|shortsLockupViewModel|lockupViewModel)":/).slice(1)) {
      const handle = chunk.match(/"canonicalBaseUrl":"\/@([^"]+)"/)
      const name = chunk.match(/"ownerText":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/) || chunk.match(/"longBylineText":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/)
      const title = chunk.match(/"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/) || chunk.match(/"accessibilityText":"((?:[^"\\]|\\.)*)"/)
      if (!handle) continue
      const h = decodeURIComponent(handle[1])
      hits[h] ??= { handle: h, name: name ? unescapeJson(name[1]) : '', titles: [] }
      if (title && hits[h].titles.length < 4) hits[h].titles.push(unescapeJson(title[1]))
    }
    return new Response(JSON.stringify({ bytes: page.length, channels: Object.values(hits) }, null, 1), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
  }
  const probeList = url.searchParams.get('probe')
  if (probeList) {
    return new Response(JSON.stringify(await probe(probeList.split(',').map((h) => h.trim()).filter(Boolean)), null, 1), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    })
  }
  const results = await Promise.all(CHANNELS.map((c) => channelVideos(c).catch(() => [] as Video[])))
  const seen = new Set<string>()
  const videos = results
    .flat()
    .filter((v) => (seen.has(v.id) ? false : (seen.add(v.id), true)))
    .sort((a, b) => b.published.localeCompare(a.published))
  const channelsOk = results.filter((r) => r.length).length
  if (url.searchParams.has('summary')) {
    // Grown-up check: how many videos per channel and category, plus a few sample titles.
    const count = (f: (v: Video) => boolean) => videos.filter(f).length
    const summary = {
      total: videos.length,
      shorts: count((v) => v.short),
      perChannel: Object.fromEntries(CHANNELS.map((c, i) => [c.name, { videos: results[i].filter((v) => !v.short).length, shorts: results[i].filter((v) => v.short).length, sample: results[i].slice(0, 3).map((v) => `${v.short ? '[S] ' : ''}${v.title} (${v.seconds}s)`) }])),
      perCategory: Object.fromEntries(Object.keys(CATEGORY_WORDS).map((k) => [k, count((v) => v.cats.includes(k))])),
    }
    return new Response(JSON.stringify(summary, null, 1), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
  }
  const body = JSON.stringify({ updated: new Date().toISOString(), channels: channelsOk, videos })
  return new Response(body, {
    status: videos.length ? 200 : 503,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      // Fresh for 6 hours at the edge, then served stale for a day while it refreshes.
      'Cache-Control': videos.length ? 'public, s-maxage=21600, stale-while-revalidate=86400' : 'no-store',
    },
  })
}
