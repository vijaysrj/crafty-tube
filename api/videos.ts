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
]

// Keywords that put a video into a category, matched against the title.
const CATEGORY_WORDS: Record<string, string[]> = {
  drawing: ['draw', 'drawing', 'sketch', 'doodle', 'cartoon', 'how to draw', 'directed drawing'],
  painting: ['paint', 'painting', 'watercolor', 'watercolour', 'acrylic', 'gouache', 'colour', 'color', 'pastel', 'crayon', 'marker'],
  paper: ['origami', 'paper', 'fold', 'card', 'pop up', 'pop-up', 'kirigami', 'bookmark', 'envelope', 'quilling', 'collage'],
  clay: ['clay', 'slime', 'play-doh', 'playdoh', 'playdough', 'dough', 'squishy', 'polymer', 'sculpt', 'air dry', 'salt dough'],
  recycled: ['recycle', 'recycled', 'cardboard', 'bottle', 'toilet roll', 'toilet paper roll', 'egg carton', 'upcycle', 'jar', 'tin can', 'paper plate', 'cereal box'],
  yarn: ['sew', 'sewing', 'knit', 'crochet', 'yarn', 'felt', 'pom pom', 'pompom', 'embroider', 'bracelet', 'bead', 'jewelry', 'jewellery', 'weave', 'weaving', 'string'],
  holiday: ['christmas', 'xmas', 'santa', 'reindeer', 'snowman', 'snowflake', 'ornament', 'holiday', 'winter', 'diwali', 'halloween', 'easter', 'valentine', 'new year', 'thanksgiving', 'hanukkah', 'advent', 'gingerbread', 'mother\'s day', 'father\'s day'],
}

// Anything matching these is left out, to keep the feed gentle.
const BLOCK_WORDS = ['scary', 'horror', 'creepy', 'prank', 'blood', 'kill', 'gun', 'weapon', 'knife', 'zombie', 'demon', 'fight', 'sexy', 'kiss', 'dating', 'boyfriend', 'girlfriend', 'giveaway', 'sponsor', 'live stream', 'livestream', 'podcast', 'vlog', 'q&a', 'storytime', 'drama', 'haul', 'unbox', 'small business', 'smallbusiness', 'my shop', 'shop small', 'life chat', 'mystery', 'art teacher', 'students',
  // Personality-led videos rather than how-to tutorials.
  'with me', 'flip through', 'flip-through', 'my first', 'i tried', 'trying', 'testing', 'challenge', 'react', ' vs ', 'battle', 'update', 'review', 'introducing', 'face reveal', 'day in the life', 'routine', 'behind the scenes', 'announcement', 'is here',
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
  if (!cats.length || (cats.length === 1 && cats[0] === 'holiday')) cats.unshift(fallback)
  return [...new Set(cats)]
}

async function channelVideos(c: Channel): Promise<Video[]> {
  const id = await channelId(c)
  if (!id) return []
  // The RSS feed has titles, dates and views; the Videos tab has lengths.
  // Shorts are not on the Videos tab, so they are left out on purpose.
  const [xml, page] = await Promise.all([get(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`), get(`https://www.youtube.com/@${c.handle}/videos?hl=en`)])
  if (!xml || !page) return []
  const lengths = videoDurations(page)
  // Safety check: the feed must belong to the channel we expect, by name.
  const author = norm(pick(xml.split('<entry>')[0], /<name>([\s\S]*?)<\/name>/))
  const want = norm(c.name)
  if (!author || !(author.includes(want) || want.includes(author))) return []
  const out: Video[] = []
  for (const entry of xml.split('<entry>').slice(1)) {
    const vid = pick(entry, /<yt:videoId>([^<]+)<\/yt:videoId>/)
    const title = pick(entry, /<title>([\s\S]*?)<\/title>/)
    if (!vid || !title) continue
    const lower = title.toLowerCase()
    if (BLOCK_WORDS.some((w) => lower.includes(w))) continue
    const seconds = lengths.get(vid)
    if (!seconds || seconds < 60) continue
    const views = Number(pick(entry, /<media:statistics views="(\d+)"/)) || 0
    out.push({
      id: vid,
      title,
      channel: c.name,
      published: pick(entry, /<published>([^<]+)<\/published>/),
      views,
      seconds,
      cats: categorize(title, c.cat),
    })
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
      return { handle, id, author, titles, pageLen: page.length, durations: Object.fromEntries([...durs].slice(0, 4)) }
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
