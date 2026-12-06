import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { detectTV, focusEl, startRemoteNav } from './tv'

// TV mode: big text, focus rings and remote-control (arrow keys + OK + Back) navigation.
const TV = detectTV()
if (TV) {
  document.documentElement.classList.add('tv')
  const size = () => (document.documentElement.style.fontSize = `${Math.round(Math.max(20, Math.min(30, window.innerWidth * 0.0125)))}px`)
  size()
  window.addEventListener('resize', size)
}

type Video = {
  id: string
  title: string
  channel: string
  published: string
  views: number
  seconds: number
  short: boolean
  cats: string[]
}

type Feed = { updated: string; videos: Video[] }

const CATEGORIES = [
  { key: 'all', label: 'Everything', emoji: '🌈', color: 'bg-grape', tint: 'bg-grape/15' },
  { key: 'drawing', label: 'Drawing', emoji: '✏️', color: 'bg-sky', tint: 'bg-sky/15' },
  { key: 'painting', label: 'Painting', emoji: '🎨', color: 'bg-bubble', tint: 'bg-bubble/15' },
  { key: 'paper', label: 'Paper & Origami', emoji: '📄', color: 'bg-tang', tint: 'bg-tang/15' },
  { key: 'squishy', label: 'Squishies', emoji: '🍡', color: 'bg-[#FF8FB1]', tint: 'bg-[#FF8FB1]/15' },
  { key: 'clay', label: 'Clay & Dough', emoji: '🧸', color: 'bg-mint', tint: 'bg-mint/15' },
  { key: 'recycled', label: 'Recycled Crafts', emoji: '♻️', color: 'bg-[#6BCB3B]', tint: 'bg-[#6BCB3B]/15' },
  { key: 'yarn', label: 'Yarn, Beads & Sewing', emoji: '🧶', color: 'bg-[#E0559B]', tint: 'bg-[#E0559B]/15' },
  { key: 'holiday', label: 'Holiday Crafts', emoji: '🎄', color: 'bg-[#E5484D]', tint: 'bg-[#E5484D]/15' },
] as const

type CatKey = (typeof CATEGORIES)[number]['key']
// "How much time do you have?" filters, in minutes (max is exclusive).
const TIMES = [
  { key: 'any', label: 'Any length', emoji: '🕒', min: 0, max: Infinity },
  { key: 'quick', label: 'Quick ideas (Shorts)', emoji: '⚡', min: 0, max: 0 },
  { key: 'tiny', label: 'Under 5 min', emoji: '🐞', min: 0, max: 5 },
  { key: 'short', label: '5 to 15 min', emoji: '🐢', min: 5, max: 15 },
  { key: 'medium', label: '15 to 30 min', emoji: '🦒', min: 15, max: 30 },
  { key: 'long', label: '30 min or more', emoji: '🐘', min: 30, max: Infinity },
] as const
type TimeKey = (typeof TIMES)[number]['key']
type Sort = 'new' | 'loved'
type View = 'browse' | 'box'

const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.key, c])) as Record<CatKey, (typeof CATEGORIES)[number]>
const PAGE = 12

// ---------- tiny localStorage helpers ----------
function useStoredSet(key: string) {
  const [set, setSet] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(key) || '[]'))
    } catch {
      return new Set()
    }
  })
  const save = (next: Set<string>) => {
    setSet(next)
    try {
      localStorage.setItem(key, JSON.stringify([...next]))
    } catch {
      /* private mode: keep it in memory only */
    }
  }
  const toggle = (id: string) => {
    const next = new Set(set)
    next.has(id) ? next.delete(id) : next.add(id)
    save(next)
  }
  const add = (id: string) => {
    if (set.has(id)) return
    save(new Set(set).add(id))
  }
  return { set, toggle, add }
}

// ---------- helpers ----------
const thumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`

function ago(iso: string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
  if (days < 1) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  if (days < 30) return `${Math.floor(days / 7)} wk ago`
  if (days < 365) return `${Math.floor(days / 30)} mo ago`
  return `${Math.floor(days / 365)} yr ago`
}

function duration(sec: number) {
  const m = Math.floor(sec / 60)
  const h = Math.floor(m / 60)
  const ss = String(sec % 60).padStart(2, '0')
  return h ? `${h}:${String(m % 60).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

// Counts videos opened today on this device, for the gentle "time to make it" message.
function useToday() {
  const key = 'crafty:today'
  const stamp = new Date().toDateString()
  const [ids, setIds] = useState<string[]>(() => {
    try {
      const d = JSON.parse(localStorage.getItem(key) || '{}')
      return d.date === stamp ? d.ids : []
    } catch {
      return []
    }
  })
  const add = useCallback(
    (id: string) =>
      setIds((prev) => {
        if (prev.includes(id)) return prev
        const next = [...prev, id]
        try {
          localStorage.setItem(key, JSON.stringify({ date: stamp, ids: next }))
        } catch {
          /* ignore */
        }
        return next
      }),
    [stamp],
  )
  return useMemo(() => ({ count: ids.length, add }), [ids.length, add])
}

function compact(n: number) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`
  if (n >= 1e3) return `${Math.round(n / 1e3)}K`
  return String(n)
}

const GREETINGS = ['What will you make today?', 'Ready to get crafty?', 'Grab your crayons!', 'Let’s make something amazing!', 'Time to create!']

// ---------- main app ----------
export default function App() {
  const [feed, setFeed] = useState<Feed | null>(null)
  const [error, setError] = useState(false)
  const [cat, setCat] = useState<CatKey>('all')
  const [time, setTime] = useState<TimeKey>('any')
  const [sort, setSort] = useState<Sort>('new')
  const [query, setQuery] = useState('')
  const [view, setView] = useState<View>('browse')
  const [limit, setLimit] = useState(PAGE)
  const [playing, setPlaying] = useState<Video | null>(null)
  const favs = useStoredSet('crafty:favs')
  const watched = useStoredSet('crafty:watched')
  const today = useToday()
  const [nudgeHidden, setNudgeHidden] = useState(false)
  const [greeting] = useState(() => GREETINGS[Math.floor(Math.random() * GREETINGS.length)])

  useEffect(() => {
    let alive = true
    const load = async () => {
      for (const url of ['/api/videos', '/fallback.json']) {
        try {
          const r = await fetch(url)
          if (!r.ok) continue
          const data = (await r.json()) as Feed
          if (data.videos?.length) {
            if (alive) setFeed(data)
            return
          }
        } catch {
          /* try the next source */
        }
      }
      if (alive) setError(true)
    }
    load()
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => setLimit(PAGE), [cat, time, sort, query, view])

  const videos = useMemo(() => {
    if (!feed) return []
    const q = query.trim().toLowerCase()
    let list = feed.videos.filter((v) => {
      if (view === 'box' && !favs.set.has(v.id)) return false
      if (cat !== 'all' && !v.cats.includes(cat)) return false
      if (time === 'quick' && !v.short) return false
      if (time !== 'quick' && time !== 'any') {
        const t = TIMES.find((x) => x.key === time)!
        // Shorts are under 3 minutes, so they count as "Under 5 min".
        const secs = v.short ? 60 : v.seconds
        if (secs < t.min * 60 || secs >= t.max * 60) return false
      }
      if (q && !`${v.title} ${v.channel}`.toLowerCase().includes(q)) return false
      return true
    })
    if (sort === 'loved') list = [...list].sort((a, b) => b.views - a.views)
    return list
  }, [feed, cat, time, sort, query, view, favs.set])

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: feed?.videos.length ?? 0 }
    feed?.videos.forEach((v) => v.cats.forEach((k) => (c[k] = (c[k] || 0) + 1)))
    return c
  }, [feed])

  // TV remote: remember which card opened the player so Back returns to it.
  const lastFocus = useRef<HTMLElement | null>(null)
  // Opening a video adds a history entry, so the phone's back button closes it.
  const open = useCallback(
    (v: Video) => {
      if (!playing) {
        history.pushState({ crafty: true }, '')
        lastFocus.current = document.activeElement as HTMLElement | null
      }
      setPlaying(v)
      watched.add(v.id)
      today.add(v.id)
    },
    [playing, watched, today],
  )
  const close = useCallback(() => {
    if (history.state?.crafty) history.back()
    else setPlaying(null)
  }, [])

  const nav = useRef({ playing, view, close, setView })
  nav.current = { playing, view, close, setView }
  useEffect(() => {
    if (!TV) return
    return startRemoteNav(() => {
      const n = nav.current
      if (n.playing) n.close()
      else if (n.view === 'box') n.setView('browse')
      else if (window.scrollY > 40) {
        window.scrollTo({ top: 0, behavior: 'smooth' })
        focusEl(document.querySelector('main article button') as HTMLElement | null)
      } else return false
      return true
    })
  }, [])
  useEffect(() => {
    if (!TV) return
    if (!playing && lastFocus.current) {
      const el = lastFocus.current
      lastFocus.current = null
      if (document.contains(el)) focusEl(el)
    }
  }, [playing])
  // On TV, start with the first craft selected so the remote works right away.
  useEffect(() => {
    if (!TV || !feed) return
    const t = window.setTimeout(() => {
      if (document.activeElement === document.body) focusEl(document.querySelector('main article button') as HTMLElement | null)
    }, 300)
    return () => window.clearTimeout(t)
  }, [feed, view])
  useEffect(() => {
    const onPop = () => setPlaying(null)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const surprise = () => {
    const pool = videos.length ? videos : feed?.videos ?? []
    if (pool.length) open(pool[Math.floor(Math.random() * pool.length)])
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 sm:px-6" style={{ paddingTop: 'max(env(safe-area-inset-top), 12px)' }}>
      <Header favCount={favs.set.size} view={view} setView={setView} />

      {/* Hero */}
      <section className="relative mt-4 overflow-hidden rounded-[28px] border-[3px] border-ink bg-gradient-to-br from-sunny via-[#FFB36B] to-bubble p-5 shadow-pop sm:mt-6 sm:p-8">
        <Doodles />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-ink/70">Hi, little artist 👋</p>
            <h2 className="mt-1 text-[1.75rem] font-bold leading-tight sm:text-4xl">
              {view === 'box' ? 'Your Craft Box ❤️' : greeting}
            </h2>
            <p className="mt-1 max-w-md text-base text-ink/80 sm:text-lg">
              {view === 'box'
                ? 'All the projects you saved. Tap the heart on any video to add it here.'
                : 'Pick a craft, watch the steps, then make your own!'}
            </p>
          </div>
          <button
            onClick={surprise}
            className="wiggle inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-full border-[3px] border-ink bg-white px-6 py-3 text-lg font-bold shadow-popSm transition active:translate-y-1 active:shadow-none sm:self-auto"
          >
            <span className="text-2xl">🎲</span> Surprise me!
          </button>
        </div>
      </section>

      {/* Search */}
      <div className="mt-5 flex items-center gap-2 rounded-full border-[3px] border-ink bg-white px-4 py-2.5 shadow-popSm focus-within:ring-4 focus-within:ring-sky/30">
        <span className="text-xl" aria-hidden>🔍</span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search… unicorn, butterfly, snowflake, cat"
          className="w-full bg-transparent text-lg outline-none placeholder:text-ink/40"
          enterKeyHint="search"
          aria-label="Search crafts"
        />
        {query && (
          <button onClick={() => setQuery('')} className="rounded-full bg-ink/10 px-3 py-1 text-sm font-semibold" aria-label="Clear search">
            Clear
          </button>
        )}
      </div>

      {/* Categories */}
      <nav className="no-scrollbar -mx-4 mt-5 flex gap-2.5 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:px-0" aria-label="Craft categories">
        {CATEGORIES.filter((c) => !feed || c.key === 'all' || counts[c.key]).map((c) => {
          const active = cat === c.key
          return (
            <button
              key={c.key}
              onClick={() => setCat(c.key)}
              aria-pressed={active}
              className={`flex shrink-0 items-center gap-2 rounded-2xl border-[3px] border-ink px-4 py-2 text-base font-semibold transition active:translate-y-0.5 ${
                active ? `${c.color} text-white shadow-popSm` : 'bg-white hover:-translate-y-0.5'
              }`}
            >
              <span className="text-xl">{c.emoji}</span>
              <span className="whitespace-nowrap">{c.label}</span>
              {feed && (
                <span className={`rounded-full px-2 text-xs font-bold ${active ? 'bg-white/25' : 'bg-ink/10'}`}>{counts[c.key] || 0}</span>
              )}
            </button>
          )
        })}
      </nav>

      {/* Time + sort */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="mr-1 text-base font-semibold text-ink/70">⏱️ How much time do you have?</span>
        {TIMES.map((t) => (
          <button
            key={t.key}
            onClick={() => setTime(t.key)}
            aria-pressed={time === t.key}
            className={`rounded-full border-[3px] border-ink px-3.5 py-1.5 text-sm font-semibold transition active:translate-y-0.5 sm:text-base ${
              time === t.key ? 'bg-ink text-white' : 'bg-white hover:-translate-y-0.5'
            }`}
          >
            {t.emoji} {t.label}
          </button>
        ))}
      </div>
      <div className="mt-3 flex justify-end">
        <Segmented
          value={sort}
          onChange={setSort}
          options={[
            { value: 'new', label: '✨ Newest' },
            { value: 'loved', label: '💖 Most loved' },
          ]}
        />
      </div>

      {view === 'browse' && today.count >= 2 && !nudgeHidden && (
        <div className="pop-in mt-5 flex items-start gap-3 rounded-3xl border-[3px] border-ink bg-mint/90 p-4 shadow-popSm">
          <span className="float text-4xl">🌟</span>
          <div className="flex-1">
            <p className="text-lg font-bold">You watched {today.count} crafts today. Amazing!</p>
            <p className="text-ink/80">Now it’s your turn. Grab your supplies and make one. Your saved crafts are in your Craft Box ❤️</p>
          </div>
          <button onClick={() => setNudgeHidden(true)} className="rounded-full bg-white/70 px-3 py-1 text-sm font-semibold" aria-label="Hide message">
            ✕
          </button>
        </div>
      )}

      {/* Grid */}
      <main className="mt-6">
        {!feed && !error && <Skeletons />}
        {error && (
          <Empty emoji="🙈" title="Oops! The craft videos are hiding." text="Check the internet and try again in a moment." action={{ label: 'Try again', onClick: () => location.reload() }} />
        )}
        {feed && videos.length === 0 && (
          <Empty
            emoji={view === 'box' ? '📦' : '🔎'}
            title={view === 'box' ? 'Your Craft Box is empty' : 'No crafts found'}
            text={view === 'box' ? 'Tap the ♡ on any video to save it for later.' : 'Try another word or pick a different category.'}
            action={view === 'box' ? { label: 'Find crafts', onClick: () => setView('browse') } : { label: 'Show everything', onClick: () => { setQuery(''); setCat('all'); setTime('any') } }}
          />
        )}
        <div className="grid grid-cols-1 gap-5 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {videos.slice(0, limit).map((v, i) => (
            <Card key={v.id} v={v} i={i} fav={favs.set.has(v.id)} seen={watched.set.has(v.id)} onOpen={() => open(v)} onFav={() => favs.toggle(v.id)} />
          ))}
        </div>
        {videos.length > limit && (
          <div className="mt-8 flex justify-center">
            <button
              onClick={() => setLimit((l) => l + PAGE)}
              className="rounded-full border-[3px] border-ink bg-mint px-8 py-3 text-lg font-bold text-ink shadow-popSm transition active:translate-y-1 active:shadow-none"
            >
              Show more crafts 👇
            </button>
          </div>
        )}
      </main>

      <Footer updated={feed?.updated} />

      {playing && (
        <Player
          v={playing}
          fav={favs.set.has(playing.id)}
          onFav={() => favs.toggle(playing.id)}
          onClose={close}
          watchedToday={today.count}
        />
      )}
    </div>
  )
}

// ---------- pieces ----------
function Header({ favCount, view, setView }: { favCount: number; view: View; setView: (v: View) => void }) {
  const install = useInstall()
  const letters = 'Crafty'.split('')
  const colors = ['text-bubble', 'text-tang', 'text-sunny', 'text-mint', 'text-sky', 'text-grape']
  return (
    <header className="flex items-center justify-between gap-2">
      <button onClick={() => setView('browse')} className="flex items-center gap-2.5" aria-label="Crafty Tube home">
        <img src="/icon.svg" alt="" className="h-10 w-10 min-[400px]:h-11 min-[400px]:w-11 rounded-2xl border-[3px] border-ink shadow-popSm sm:h-12 sm:w-12" />
        <h1 className="text-[1.375rem] min-[400px]:text-[1.625rem] font-bold leading-none tracking-tight sm:text-3xl" style={{ WebkitTextStroke: '0px' }}>
          {letters.map((l, i) => (
            <span key={i} className={colors[i]} style={{ textShadow: '2px 2px 0 #3B2A4A' }}>
              {l}
            </span>
          ))}
          <span className="ml-1.5 text-ink">Tube</span>
        </h1>
      </button>
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {install.show && (
          <button
            onClick={install.start}
            aria-label="Add Crafty Tube to your Home Screen"
            className="inline-flex items-center gap-1.5 rounded-full border-[3px] border-ink bg-sky px-3 py-2 font-semibold text-white shadow-popSm transition active:translate-y-0.5 sm:px-4"
          >
            <span className="text-lg">📲</span>
            <span className="hidden sm:inline">Add to Home Screen</span>
          </button>
        )}
        <button
          onClick={() => setView(view === 'box' ? 'browse' : 'box')}
          aria-pressed={view === 'box'}
          className={`inline-flex items-center gap-1.5 rounded-full border-[3px] border-ink px-3 py-2 font-semibold shadow-popSm sm:px-4 transition active:translate-y-0.5 ${
            view === 'box' ? 'bg-bubble text-white' : 'bg-white'
          }`}
        >
          <span className="text-lg">{view === 'box' ? '🏠' : '❤️'}</span>
          <span className="hidden min-[400px]:inline">{view === 'box' ? 'All crafts' : 'My Craft Box'}</span>
          <span className="min-[400px]:hidden">{view === 'box' ? 'All' : 'Saved'}</span>
          {view !== 'box' && favCount > 0 && <span className="rounded-full bg-bubble px-2 text-xs font-bold text-white">{favCount}</span>}
        </button>
      </div>
      {install.show && <InstallHint onOpen={install.start} />}
      {install.sheet && <InstallSheet onClose={install.close} />}
    </header>
  )
}

function Card({ v, i, fav, seen, onOpen, onFav }: { v: Video; i: number; fav: boolean; seen: boolean; onOpen: () => void; onFav: () => void }) {
  const main = CAT[(v.cats.find((c) => c !== 'holiday') ?? v.cats[0]) as CatKey] ?? CAT.all
  const tilt = ['-rotate-1', 'rotate-1', 'rotate-0', '-rotate-[0.5deg]', 'rotate-[0.5deg]'][i % 5]
  return (
    <article className={`pop-in group relative h-full ${tilt} transition hover:rotate-0`} style={{ animationDelay: `${Math.min(i % PAGE, 12) * 30}ms` }}>
      <button onClick={onOpen} className="flex h-full w-full flex-col overflow-hidden rounded-3xl border-[3px] border-ink bg-white text-left shadow-pop transition group-hover:-translate-y-1 active:translate-y-0.5">
        <div className="relative aspect-video overflow-hidden bg-ink/10">
          <img src={thumb(v.id)} alt="" loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
          <span className="absolute inset-0 grid place-items-center opacity-0 transition group-hover:opacity-100">
            <span className="grid h-14 w-14 place-items-center rounded-full border-[3px] border-ink bg-white text-2xl shadow-popSm">▶</span>
          </span>
          {v.short ? (
            <span className="absolute bottom-2 right-2 rounded-lg border-2 border-ink bg-sunny px-2 py-0.5 text-xs font-bold">⚡ Quick idea</span>
          ) : (
            v.seconds > 0 && <span className="absolute bottom-2 right-2 rounded-lg bg-ink/85 px-2 py-0.5 text-xs font-bold text-white">{duration(v.seconds)}</span>
          )}
          {seen && <span className="absolute bottom-2 left-2 rounded-full bg-ink/80 px-2.5 py-0.5 text-xs font-semibold text-white">✓ Watched</span>}
        </div>
        <div className="p-3.5 pr-12">
          <h3 className="line-clamp-2 text-[1.0625rem] font-semibold leading-snug">{v.title}</h3>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm text-ink/70">
            <span className={`rounded-full ${main.tint} px-2 py-0.5 font-semibold text-ink`}>
              {main.emoji} {main.label}
            </span>
            <span className="truncate">{v.channel}</span>
          </div>
          <p className="mt-1 text-xs text-ink/50">
            {ago(v.published)}
            {v.views > 0 && ` · ${compact(v.views)} views`}
          </p>
        </div>
      </button>
      <button
        onClick={onFav}
        data-tv-inner
        aria-label={fav ? 'Remove from Craft Box' : 'Save to Craft Box'}
        aria-pressed={fav}
        className={`absolute bottom-3 right-3 grid h-10 w-10 place-items-center rounded-full border-[3px] border-ink text-lg transition active:scale-90 ${fav ? 'bg-bubble text-white' : 'bg-white'}`}
      >
        {fav ? '❤️' : '♡'}
      </button>
    </article>
  )
}

function Player({ v, fav, onFav, onClose, watchedToday }: { v: Video; fav: boolean; onFav: () => void; onClose: () => void; watchedToday: number }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => !TV && e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-ink/70 backdrop-blur-sm" onClick={onClose} role="dialog" aria-modal="true" aria-label={v.title}>
      <div className={`mx-auto flex min-h-full ${TV ? 'max-w-[94vw]' : v.short ? 'max-w-md' : 'max-w-5xl'} items-start justify-center p-3 sm:items-center sm:p-6`} style={{ paddingTop: 'max(env(safe-area-inset-top), 12px)' }}>
        <div className="pop-in w-full overflow-hidden rounded-[28px] border-[3px] border-ink bg-cream shadow-pop" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between gap-2 border-b-[3px] border-ink bg-white px-3 py-2">
            <button onClick={onClose} className="inline-flex items-center gap-1 rounded-full bg-ink/10 px-4 py-2 font-semibold active:scale-95">
              ← Back
            </button>
            <button
              onClick={onFav}
              className={`inline-flex items-center gap-1.5 rounded-full border-[3px] border-ink px-4 py-1.5 font-semibold transition active:scale-95 ${fav ? 'bg-bubble text-white' : 'bg-white'}`}
            >
              {fav ? '❤️ Saved' : '♡ Save to Craft Box'}
            </button>
          </div>
          <SafePlayer key={v.id} v={v} onClose={onClose} watchedToday={watchedToday} />
          <div className="p-4 sm:p-5">
            <h2 className="text-xl font-bold leading-snug sm:text-2xl">{v.title}</h2>
            <p className="mt-1 text-ink/70">by {v.channel}</p>
            <div className="mt-3 rounded-2xl border-2 border-dashed border-ink/30 bg-white/70 p-3 text-sm sm:text-base">
              🧺 <b>Crafter’s tip:</b> Get your supplies ready first, then pause the video at each step and make it along with the video. Ask a grown-up before using scissors, glue guns or paint!
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// ---------- safe YouTube player ----------
// Uses YouTube's privacy-enhanced player and covers it with our own screen whenever the
// video is paused or finished, so YouTube's "more videos" suggestions never show.
type YTPlayer = { playVideo: () => void; pauseVideo: () => void; seekTo: (s: number, a: boolean) => void; getCurrentTime: () => number; getPlayerState: () => number; getIframe: () => HTMLIFrameElement; destroy: () => void }
type YTNamespace = { Player: new (el: HTMLElement, opts: unknown) => YTPlayer }
declare global {
  interface Window {
    YT?: YTNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}

let ytReady: Promise<YTNamespace> | null = null
function loadYT(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (!ytReady) {
    ytReady = new Promise((resolve) => {
      const prev = window.onYouTubeIframeAPIReady
      window.onYouTubeIframeAPIReady = () => {
        prev?.()
        resolve(window.YT!)
      }
      const s = document.createElement('script')
      s.src = 'https://www.youtube.com/iframe_api'
      s.async = true
      document.head.appendChild(s)
    })
  }
  return ytReady
}

function SafePlayer({ v, onClose, watchedToday }: { v: Video; onClose: () => void; watchedToday: number }) {
  const host = useRef<HTMLDivElement>(null)
  const player = useRef<YTPlayer | null>(null)
  const [state, setState] = useState<'ready' | 'playing' | 'paused' | 'ended'>('ready')

  useEffect(() => {
    let dead = false
    let pauseTimer: number | undefined
    if (TV) window.setTimeout(() => playBtn.current?.focus({ preventScroll: true }), 50)
    loadYT().then((YT) => {
      if (dead || !host.current) return
      const el = document.createElement('div')
      host.current.appendChild(el)
      player.current = new YT.Player(el, {
        host: 'https://www.youtube-nocookie.com',
        videoId: v.id,
        width: '100%',
        height: '100%',
        playerVars: { autoplay: 1, rel: 0, modestbranding: 1, playsinline: 1, iv_load_policy: 3, fs: 1, cc_load_policy: 0, origin: location.origin },
        events: {
          onReady: () => {
            // On TV the remote drives our own buttons, so keep focus out of YouTube's frame.
            if (TV) player.current?.getIframe()?.setAttribute('tabindex', '-1')
          },
          onStateChange: (e: { data: number }) => {
            if (dead) return
            window.clearTimeout(pauseTimer)
            if (e.data === 1 || e.data === 3) setState('playing')
            else if (e.data === 0) setState('ended')
            // Wait a moment so dragging the progress bar does not flash the cover.
            else if (e.data === 2) pauseTimer = window.setTimeout(() => player.current?.getPlayerState() === 2 && setState('paused'), 350)
          },
        },
      })
    })
    return () => {
      dead = true
      window.clearTimeout(pauseTimer)
      try {
        player.current?.destroy()
      } catch {
        /* already gone */
      }
      player.current = null
    }
  }, [v.id])

  const play = () => {
    player.current?.playVideo()
    setState('playing')
  }
  const replay = () => {
    player.current?.seekTo(0, true)
    play()
  }
  const pause = () => {
    player.current?.pauseVideo()
    setState('paused')
  }
  const rewind = () => {
    const p = player.current
    if (p) p.seekTo(Math.max(0, p.getCurrentTime() - 10), true)
  }

  // On TV, jump to the right button when the video pauses or ends.
  const box = useRef<HTMLDivElement>(null)
  const playBtn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!TV) return
    const el = state === 'ended' ? (box.current?.querySelector('[data-make]') as HTMLElement | null) : playBtn.current
    el?.focus({ preventScroll: true })
  }, [state])

  const frame = v.short
    ? { className: 'relative mx-auto', style: { height: TV ? '72vh' : '70vh', maxHeight: TV ? undefined : 640, width: TV ? '40.5vh' : '39.375vh', maxWidth: TV ? '100%' : 'min(100%, 360px)' } }
    : { className: 'relative mx-auto aspect-video w-full', style: TV ? { width: '128vh', maxWidth: '100%' } : undefined }

  return (
    <div className="bg-ink">
    <div ref={box} className={frame.className} style={frame.style}>
      <div ref={host} className={`absolute inset-0 [&>iframe]:h-full [&>iframe]:w-full ${TV ? 'pointer-events-none' : ''}`} />
      {/* Before the first play YouTube shows only its own play button, so leave it uncovered: phones need that tap. */}
      {(state === 'paused' || state === 'ended') && (
        <div className="absolute inset-0 grid place-items-center overflow-y-auto bg-gradient-to-br from-sunny via-[#FFB36B] to-bubble p-4 text-center">
          <img src={thumb(v.id)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" />
          {state === 'ended' ? (
            <div className="relative">
              <div className="text-5xl sm:text-6xl">🎉</div>
              <p className="mt-1 text-2xl font-bold sm:text-3xl">All done! Now it’s your turn ✂️</p>
              <p className="mx-auto mt-1 max-w-md text-base font-medium text-ink/80 sm:text-lg">
                {watchedToday >= 2 ? 'You learned lots today. Go make something wonderful and show someone!' : 'Grab your supplies and make your own. You can watch again if you need a step.'}
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <button onClick={replay} className="rounded-full border-[3px] border-ink bg-white px-5 py-2 font-bold shadow-popSm active:translate-y-0.5">↺ Watch again</button>
                <button data-make onClick={onClose} className="rounded-full border-[3px] border-ink bg-mint px-5 py-2 font-bold shadow-popSm active:translate-y-0.5">I’m going to make it! 🎨</button>
              </div>
            </div>
          ) : (
            <button onClick={play} className="relative flex flex-col items-center gap-2" aria-label="Keep watching">
              <span className={`grid h-20 w-20 place-items-center rounded-full border-[4px] border-ink bg-white text-4xl shadow-pop transition active:scale-95 sm:h-24 sm:w-24`}>
                ▶
              </span>
              <span className="rounded-full bg-white/90 px-4 py-1 text-lg font-bold">{TV ? 'Press OK to keep watching' : 'Tap to keep watching'}</span>
            </button>
          )}
        </div>
      )}
    </div>
    {TV && (
      <div className="flex flex-wrap items-center justify-center gap-3 bg-white px-3 py-3">
        <button ref={playBtn} onClick={state === 'playing' ? pause : play} className="rounded-full border-[3px] border-ink bg-sunny px-6 py-2 text-lg font-bold">
          {state === 'playing' ? '⏸ Pause' : '▶ Play'}
        </button>
        <button onClick={rewind} className="rounded-full border-[3px] border-ink bg-white px-6 py-2 text-lg font-bold">⏪ Back 10 sec</button>
        <button onClick={replay} className="rounded-full border-[3px] border-ink bg-white px-6 py-2 text-lg font-bold">↺ Start again</button>
        <button onClick={onClose} className="rounded-full border-[3px] border-ink bg-mint px-6 py-2 text-lg font-bold">← All crafts</button>
      </div>
    )}
    </div>
  )
}

function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="inline-flex rounded-full border-[3px] border-ink bg-white p-1 shadow-popSm">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition sm:px-4 sm:text-base ${value === o.value ? 'bg-ink text-white' : 'text-ink/70 hover:text-ink'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

function Skeletons() {
  return (
    <div className="grid grid-cols-1 gap-5 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="animate-pulse overflow-hidden rounded-3xl border-[3px] border-ink/20 bg-white">
          <div className="aspect-video bg-ink/10" />
          <div className="space-y-2 p-4">
            <div className="h-4 w-4/5 rounded-full bg-ink/10" />
            <div className="h-4 w-1/2 rounded-full bg-ink/10" />
          </div>
        </div>
      ))}
      <p className="col-span-full text-center text-lg font-semibold text-ink/60">Gathering glitter and glue… ✨</p>
    </div>
  )
}

function Empty({ emoji, title, text, action }: { emoji: string; title: string; text: string; action: { label: string; onClick: () => void } }) {
  return (
    <div className="mx-auto max-w-md rounded-3xl border-[3px] border-dashed border-ink/40 bg-white/80 p-8 text-center">
      <div className="float text-6xl">{emoji}</div>
      <h3 className="mt-3 text-2xl font-bold">{title}</h3>
      <p className="mt-1 text-ink/70">{text}</p>
      <button onClick={action.onClick} className="mt-4 rounded-full border-[3px] border-ink bg-sunny px-6 py-2.5 font-bold shadow-popSm active:translate-y-0.5">
        {action.label}
      </button>
    </div>
  )
}

function Doodles() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 select-none text-3xl sm:text-4xl">
      <span className="float absolute right-[6%] top-[10%] opacity-80" style={{ ['--r' as string]: '12deg' }}>⭐</span>
      <span className="float absolute right-[30%] top-[-6%] hidden opacity-70 sm:block" style={{ animationDelay: '1s' }}>✂️</span>
      <span className="float absolute bottom-[8%] right-[38%] hidden opacity-70 sm:block" style={{ animationDelay: '.5s', ['--r' as string]: '-10deg' }}>🖍️</span>
      <span className="float absolute bottom-[-4%] right-[4%] opacity-60" style={{ animationDelay: '1.5s' }}>🌸</span>
    </div>
  )
}

function Footer({ updated }: { updated?: string }) {
  return (
    <footer className="mt-14 rounded-3xl border-[3px] border-ink/15 bg-white/70 p-5 text-center text-sm text-ink/70">
      <p className="text-base font-semibold text-ink">Made with 💖 for a little artist</p>
      <p className="mt-1">
        Videos come from hand-picked “hands only” art and craft channels on YouTube, so you see the craft, not a presenter. They play in privacy mode.
        {updated && ` Updated ${ago(updated)}.`}
      </p>
      <p className="mt-1">Grown-ups: some crafts need scissors, hot glue or an oven. Please help out! ✂️</p>
    </footer>
  )
}

// ---------- install to home screen ----------
type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || !!(navigator as unknown as { standalone?: boolean }).standalone
const platform = (): 'ios' | 'android' | 'desktop' => {
  const ua = navigator.userAgent
  if (/iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios'
  if (/android/i.test(ua)) return 'android'
  return 'desktop'
}

function useInstall() {
  const [evt, setEvt] = useState<BIPEvent | null>(null)
  const [installed, setInstalled] = useState(isStandalone)
  const [sheet, setSheet] = useState(false)
  useEffect(() => {
    if (installed) return
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setEvt(e as BIPEvent)
    }
    const onInstalled = () => {
      setInstalled(true)
      setSheet(false)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [installed])
  return {
    // Shown everywhere except inside the installed app and on TVs.
    show: !installed && !TV,
    // Android/Chrome can install with one tap; everyone else gets the steps.
    start: async () => {
      if (!evt) return setSheet(true)
      await evt.prompt()
      const choice = await evt.userChoice.catch(() => null)
      setEvt(null)
      if (choice?.outcome === 'accepted') setInstalled(true)
    },
    sheet,
    close: () => setSheet(false),
  }
}

function InstallSheet({ onClose }: { onClose: () => void }) {
  const p = platform()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  const steps =
    p === 'ios'
      ? [
          ['⬆️', <>Tap the <b>Share</b> button (the square with an arrow). In Safari it’s at the bottom; in Chrome it’s at the top right.</>],
          ['➕', <>Scroll down and tap <b>Add to Home Screen</b>.</>],
          ['✅', <>Tap <b>Add</b>. The Crafty Tube icon appears on your Home Screen.</>],
        ]
      : p === 'android'
        ? [
            ['⋮', <>Tap the <b>three dots</b> menu at the top right of Chrome.</>],
            ['📲', <>Tap <b>Add to Home screen</b> (it may say <b>Install app</b>).</>],
            ['✅', <>Tap <b>Install</b> or <b>Add</b>. The Crafty Tube icon appears on your Home Screen.</>],
          ]
        : [
            ['🖥️', <>In Chrome or Edge, click the <b>install icon</b> at the right end of the address bar, or open the menu and choose <b>Install Crafty Tube</b>.</>],
            ['📱', <>On a phone or tablet, open <b>crafty-tube.vercel.app</b> and tap this button again for the steps.</>],
          ]
  return (
    <div className="fixed inset-0 z-50 grid items-end bg-ink/60 backdrop-blur-sm sm:place-items-center" onClick={onClose} role="dialog" aria-modal="true" aria-label="Add Crafty Tube to your Home Screen">
      <div
        className="pop-in mx-auto w-full max-w-md rounded-t-[28px] border-[3px] border-ink bg-cream p-5 shadow-pop sm:rounded-[28px]"
        style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 20px)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-4">
          <img src="/apple-touch-icon.png" alt="Crafty Tube icon" className="h-16 w-16 rounded-2xl border-[3px] border-ink shadow-popSm" />
          <div>
            <p className="text-xl font-bold leading-tight">Put Crafty Tube on your Home Screen</p>
            <p className="text-ink/70">It opens like an app, full screen, with this icon.</p>
          </div>
        </div>
        <ol className="mt-4 space-y-2.5">
          {steps.map(([icon, text], i) => (
            <li key={i} className="flex items-start gap-3 rounded-2xl border-2 border-ink/15 bg-white p-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-sunny text-lg font-bold">{icon}</span>
              <span className="pt-1">{text}</span>
            </li>
          ))}
        </ol>
        <button onClick={onClose} className="mt-4 w-full rounded-full border-[3px] border-ink bg-mint py-3 text-lg font-bold shadow-popSm active:translate-y-0.5">
          Got it!
        </button>
      </div>
    </div>
  )
}

// A one-time friendly tip on phones and tablets, pointing at the 📲 button.
function InstallHint({ onOpen }: { onOpen: () => void }) {
  const key = 'crafty:install-hint'
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (platform() === 'desktop') return
    try {
      if (localStorage.getItem(key) === 'no') return
    } catch {
      /* ignore */
    }
    const t = window.setTimeout(() => setOpen(true), 2500)
    return () => window.clearTimeout(t)
  }, [])
  const hide = () => {
    setOpen(false)
    try {
      localStorage.setItem(key, 'no')
    } catch {
      /* ignore */
    }
  }
  if (!open) return null
  return (
    <div className="pop-in fixed inset-x-3 bottom-3 z-40 mx-auto max-w-md rounded-3xl border-[3px] border-ink bg-white p-3 shadow-pop" style={{ marginBottom: 'env(safe-area-inset-bottom)' }}>
      <div className="flex items-center gap-3">
        <img src="/apple-touch-icon.png" alt="" className="h-12 w-12 rounded-xl border-2 border-ink" />
        <p className="flex-1 text-[0.95rem] font-bold leading-snug">Add Crafty Tube to your Home Screen!</p>
        <button
          onClick={() => {
            hide()
            onOpen()
          }}
          className="rounded-full border-[3px] border-ink bg-sky px-4 py-2 font-bold text-white"
        >
          Show me
        </button>
        <button onClick={hide} className="rounded-full bg-ink/10 px-3 py-2 text-sm font-semibold" aria-label="Close tip">
          ✕
        </button>
      </div>
    </div>
  )
}
