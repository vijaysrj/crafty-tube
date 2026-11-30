// Big-screen TV mode: detection plus arrow-key ("D-pad") navigation for TV remotes.

const TV_UA = /web0s|webos|netcast|smart-?tv|smarttv|tizen|hbbtv|bravia|viera|aquos|philipstv|vidaa|roku|crkey|googletv|android ?tv|aft[a-z]/i

// /tv or ?tv=1 turns TV mode on (and remembers it), ?tv=0 turns it off.
export function detectTV(): boolean {
  const q = new URLSearchParams(location.search).get('tv')
  const path = location.pathname.replace(/\/+$/, '') === '/tv'
  try {
    if (q === '0') localStorage.removeItem('crafty:tv')
    else if (q === '1' || path) localStorage.setItem('crafty:tv', '1')
    if (q !== '0' && localStorage.getItem('crafty:tv') === '1') return true
  } catch {
    if (q === '1' || path) return true
  }
  if (q === '0') return false
  return TV_UA.test(navigator.userAgent)
}

const FOCUSABLE = 'button:not([disabled]), input, a[href], [tabindex="0"]'

function visible(el: HTMLElement) {
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
}

type Dir = 'left' | 'right' | 'up' | 'down'

// Pick the nearest focusable element in the pressed direction.
function nextIn(dir: Dir, from: HTMLElement | null, scope: ParentNode): HTMLElement | null {
  const all = Array.prototype.slice.call(scope.querySelectorAll(FOCUSABLE)) as HTMLElement[]
  const items = all.filter(visible)
  if (!from || items.indexOf(from) < 0) {
    // Nothing focused yet: start with the first thing on screen.
    return items.filter((el) => el.getBoundingClientRect().bottom > 0)[0] || items[0] || null
  }
  const a = from.getBoundingClientRect()
  const ax = a.left + a.width / 2
  const ay = a.top + a.height / 2
  let best: HTMLElement | null = null
  let bestScore = Infinity
  for (const el of items) {
    if (el === from) continue
    const inner = el.hasAttribute('data-tv-inner')
    const b = el.getBoundingClientRect()
    const bx = b.left + b.width / 2
    const by = b.top + b.height / 2
    // A card's heart button sits inside the card: Right goes into it, Left comes back out.
    if ((dir === 'right' && from.parentElement === el.parentElement && a.left <= b.left && a.right >= b.right && a.top <= b.top && a.bottom >= b.bottom) ||
        (dir === 'left' && from.parentElement === el.parentElement && b.left <= a.left && b.right >= a.right && b.top <= a.top && b.bottom >= a.bottom)) {
      return el
    }
    // Hearts are only reached from their own card, so moving across the grid goes card to card.
    if (inner) continue
    let main: number
    let cross: number
    const sameRow = b.top < a.bottom - 4 && b.bottom > a.top + 4
    if (dir === 'right') {
      if (!sameRow || b.left < a.left + 4 || bx <= ax) continue
      main = Math.max(0, b.left - a.right)
      cross = Math.abs(by - ay)
    } else if (dir === 'left') {
      if (!sameRow || b.right > a.right - 4 || bx >= ax) continue
      main = Math.max(0, a.left - b.right)
      cross = Math.abs(by - ay)
    } else if (dir === 'down') {
      if (b.top < a.bottom - 4 && by <= ay + 4) continue
      main = Math.max(0, b.top - a.bottom)
      cross = Math.abs(bx - ax)
    } else {
      if (b.bottom > a.top + 4 && by >= ay - 4) continue
      main = Math.max(0, a.top - b.bottom)
      cross = Math.abs(bx - ax)
    }
    const score = main + cross * 2.5
    if (score < bestScore) {
      bestScore = score
      best = el
    }
  }
  return best
}

export function focusEl(el: HTMLElement | null) {
  if (!el) return
  el.focus({ preventScroll: true })
  const r = el.getBoundingClientRect()
  const pad = window.innerHeight * 0.18
  if (r.top < pad || r.bottom > window.innerHeight - pad) {
    // Keep the focused card near the middle of the screen.
    const target = el.closest('article') || el
    try {
      target.scrollIntoView({ block: 'center', behavior: 'smooth' })
    } catch {
      target.scrollIntoView(false)
    }
  }
}

const KEYS: Record<string, Dir> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Left: 'left', Right: 'right', Up: 'up', Down: 'down' }
const CODES: Record<number, Dir> = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' }

// LG's Back button is keyCode 461; other TVs send Escape, Backspace or BrowserBack.
export function isBackKey(e: KeyboardEvent) {
  const typing = (e.target as HTMLElement)?.tagName === 'INPUT'
  return e.keyCode === 461 || e.key === 'GoBack' || e.key === 'BrowserBack' || e.key === 'Escape' || (!typing && (e.key === 'Backspace' || e.keyCode === 8))
}

export function startRemoteNav(onBack: () => boolean) {
  const onKey = (e: KeyboardEvent) => {
    if (isBackKey(e)) {
      if (onBack()) e.preventDefault()
      return
    }
    const dir = KEYS[e.key] || CODES[e.keyCode]
    if (!dir) return
    const active = document.activeElement as HTMLElement | null
    if (active?.tagName === 'INPUT' && (dir === 'left' || dir === 'right')) {
      const input = active as HTMLInputElement
      const atEdge = dir === 'left' ? input.selectionStart === 0 : input.selectionEnd === input.value.length
      if (!atEdge) return
    }
    const scope = (document.querySelector('[role="dialog"]') as HTMLElement | null) || document
    const from = active && active !== document.body && scope.contains(active) ? active : null
    const next = nextIn(dir, from, scope)
    e.preventDefault()
    if (next) focusEl(next)
    else if (dir === 'up' && scope === document) window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  document.addEventListener('keydown', onKey, true)
  return () => document.removeEventListener('keydown', onKey, true)
}
