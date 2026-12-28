import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Bookmark, ChevronRight, Command, Globe2, Search, X } from 'lucide-react'
import type { Equity, searchDirectory } from '../server/directory'
import { type Position } from './book'
import { validIsin } from './isin'
import { localMatches } from './listingSearch'

type Result = ReturnType<typeof searchDirectory>
const normalize = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
const savedKey = 'meridian.equities'
export function bookmarks(): Equity[] {
  try {
    const data = JSON.parse(localStorage.getItem(savedKey) ?? '[]')
    return data.filter(
      (r: Equity) =>
        r &&
        [r.name, r.symbol, r.mic, r.market, r.currency, r.sector, r.country, r.cap, r.isin].every(
          (v) => typeof v === 'string',
        ),
    )
  } catch {
    return []
  }
}

export function SaveListing({ item }: { item: Equity }) {
  const [list, setList] = useState(bookmarks)
  const [error, setError] = useState(false)
  const same = (r: Equity) => r.symbol === item.symbol && r.mic === item.mic
  const saved = list.some(same)
  function toggle() {
    const next = saved ? list.filter((r) => !same(r)) : [item, ...list]
    try {
      localStorage.setItem(savedKey, JSON.stringify(next))
      setList(next)
      setError(false)
    } catch {
      setError(true)
    }
  }
  return (
    <>
      <button className="secondary" aria-pressed={saved} onClick={toggle}>
        <Bookmark fill={saved ? 'currentColor' : 'none'} />
        {saved ? 'Seguito' : 'Segui'}
      </button>
      {error && <small role="alert">Memoria locale non disponibile.</small>}
    </>
  )
}

type Props = {
  rows: Position[]
  pages: string[]
  tools: { name: string; run: () => void }[]
  go: (i: number) => void
  open: (s: Position) => void
  choose: (item: Equity) => void
  linkTo?: Position
}
export function Finder({ rows, pages, tools, go, open, choose, linkTo }: Props) {
  const [text, setText] = useState(linkTo?.name ?? '')
  const input = useRef<HTMLInputElement>(null)
  const [list] = useState(bookmarks)
  const [result, setResult] = useState<Result>()
  const [offset, more] = useState(0)
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [retry, again] = useState(0)
  const command = !linkTo && text.trimStart().startsWith('>')
  const q = command ? text.trimStart().slice(1).trim() : text.trim()
  const web = location.protocol !== 'file:'
  const searchable = !command && web && /[\p{L}\p{N}]/u.test(q)
  const matches = (s: string) => normalize(s).includes(normalize(q))
  const positions = linkTo || command ? [] : localMatches(rows, q)
  const links = linkTo ? [] : pages.filter(matches)
  const commands = linkTo ? [] : tools.filter((t) => matches(t.name))
  useEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [])
  useEffect(() => {
    if (!searchable) return
    const abort = new AbortController()
    const timer = window.setTimeout(
      async () => {
        wait(true)
        warn('')
        try {
          const response = await fetch('/api/directory', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ q, offset }),
            cache: 'no-store',
            signal: AbortSignal.any([abort.signal, AbortSignal.timeout(10000)]),
          })
          const data = await response.json()
          if (!response.ok || !Array.isArray(data.items)) throw Error()
          if (!abort.signal.aborted)
            setResult((prev) => (offset ? { ...data, items: [...(prev?.items ?? []), ...data.items] } : data))
        } catch {
          if (!abort.signal.aborted) warn('Catalogo non disponibile. Controlla la connessione e l’accesso.')
        } finally {
          if (!abort.signal.aborted) wait(false)
        }
      },
      offset ? 0 : 160,
    )
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [searchable, q, offset, retry])
  function change(value: string) {
    setText(value)
    if (value.trim() === text.trim()) return
    more(0)
    setResult(undefined)
    warn('')
    wait(false)
  }
  const saved = command ? [] : localMatches(list, q)
  const listings = (items: Equity[]) =>
    items.map((item) => (
      <button key={`${item.mic}:${item.symbol}`} className="match" onClick={() => choose(item)}>
        <span className="code">{item.symbol}</span>
        <span>
          <b>{item.name}</b>
          <small>
            {item.mic === 'XMIL' ? 'Euronext Milano' : item.market} · {item.currency || '—'}
          </small>
        </span>
        <ArrowUpRight size={17} />
      </button>
    ))
  const code = q.toUpperCase()
  const direct = validIsin(code) && result && !result.total
  const local = positions.length > 0 && (
    <>
      <h3>Portafoglio</h3>
      {positions.map((s) => (
        <button key={s.id} className="match" onClick={() => open(s)}>
          <span className="code">{s.symbol}</span>
          <span>
            <b>{s.name}</b>
            <small>
              {s.exchange} · {s.currency}
            </small>
          </span>
          <ChevronRight size={16} />
        </button>
      ))}
    </>
  )
  return (
    <div className="finder">
      {linkTo && (
        <small>
          Collega a {linkTo.id} · {linkTo.currency} dopo aver verificato la sede.
        </small>
      )}
      <div className="query-line">
        <Search size={19} />
        <input
          ref={input}
          type="text"
          enterKeyHint="search"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label="Cerca titolo o pagina"
          placeholder={linkTo ? 'Società, ticker o ISIN' : 'Società, ISIN o > comando'}
          maxLength={200}
          value={text}
          onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              e.currentTarget
                .closest('.finder')
                ?.querySelector<HTMLButtonElement>('.hits button:enabled')
                ?.focus()
              return
            }
            if (e.key !== 'Enter') return
            e.preventDefault()
            if (!q) return
            const page = links.find((name) => normalize(name) === normalize(q))
            const tool = commands.find((t) => normalize(t.name) === normalize(q))
            if (page) go(pages.indexOf(page))
            else if (tool) tool.run()
            else if (command && commands.length) commands[0].run()
            else if (command && links.length) go(pages.indexOf(links[0]))
            // A portfolio match must not depend on the remote directory's latency.
            else if (positions.length) open(positions[0])
            else if (saved.length) choose(saved[0])
            else if (result?.items.length) choose(result.items[0])
          }}
        />
        {text && (
          <button
            aria-label="Cancella ricerca"
            onClick={() => {
              change('')
              input.current?.focus()
            }}
          >
            <X size={18} />
          </button>
        )}
      </div>
      <div
        className="hits"
        key={q}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
          const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'))
          const index = buttons.indexOf(e.target as HTMLButtonElement)
          if (index < 0) return
          e.preventDefault()
          const next = index + (e.key === 'ArrowDown' ? 1 : -1)
          ;(buttons[next] ?? input.current)?.focus()
        }}
      >
        {!!commands.length && (
          <>
            <h3>
              <Command size={14} /> Strumenti
            </h3>
            <div className="suggestions">
              {commands.map((t) => (
                <button key={t.name} onClick={t.run}>
                  {t.name}
                  <ArrowUpRight size={13} />
                </button>
              ))}
            </div>
          </>
        )}
        {command && !links.length && !commands.length && (
          <p>Nessun comando trovato. Prova “Bilanci” o “Tesi”.</p>
        )}
        {linkTo && (
          <div className="suggestions">
            {[...new Set([linkTo.symbol, linkTo.name.split(' ')[0]])].map((name) => (
              <button key={name} onClick={() => change(name)}>
                {name}
              </button>
            ))}
          </div>
        )}
        {!q && web && !command && (
          <>
            <h3>
              <Globe2 size={14} /> Esplora le borse
            </h3>
            <div className="suggestions">
              {['Prysmian', 'Ferrari', 'ASML', 'AAPL', 'Toyota'].map((name) => (
                <button key={name} onClick={() => change(name)}>
                  {name}
                </button>
              ))}
            </div>
          </>
        )}
        {!!saved.length && (
          <>
            <h3>Seguiti</h3>
            {listings(saved)}
          </>
        )}
        {q && local}
        {searchable && (
          <>
            <h3 aria-live="polite">
              <Globe2 size={14} /> Azioni globali{' '}
              {result ? `· ${result.total.toLocaleString('it-IT')}` : !error ? '· ricerca…' : ''}
            </h3>
            {error && (
              <p role="alert">
                {error}{' '}
                <button className="text-button" onClick={() => again(retry + 1)}>
                  Riprova
                </button>
              </p>
            )}
            {result &&
              listings(
                result.items.filter((s) => !saved.some((r) => r.symbol === s.symbol && r.mic === s.mic)),
              )}
            {direct && (
              <button
                className="secondary"
                onClick={() =>
                  choose({
                    isin: code,
                    name: 'Ricerca per ISIN',
                    symbol: code,
                    currency: '',
                    mic: '',
                    market: '',
                    country: '',
                    sector: '',
                    cap: '',
                  })
                }
              >
                Apri {code}
              </button>
            )}
            {result?.total === 0 && !direct && (
              <p>
                {q.length === 1
                  ? 'Per il nome digita almeno due caratteri.'
                  : 'Nessun titolo trovato. Prova un altro nome o ticker.'}
              </p>
            )}
            {result && result.items.length < result.total && !error && (
              <button
                className="secondary"
                disabled={busy || offset >= result.items.length}
                onClick={() => more(result.items.length)}
              >
                {busy ? 'Caricamento…' : 'Altri risultati'}
              </button>
            )}
          </>
        )}
        {!q && local}
        {!!links.length && (
          <>
            <h3>Pagine</h3>
            <div className="suggestions">
              {links.map((name) => (
                <button key={name} onClick={() => go(pages.indexOf(name))}>
                  {name}
                </button>
              ))}
            </div>
          </>
        )}
        <small>
          {command
            ? 'Solo comandi locali · ↑ ↓ per scegliere, Invio per aprire.'
            : web
              ? 'Anagrafica FinanceDatabase · non sono quotazioni.'
              : 'Apri Meridian online per cercare su tutte le borse.'}
        </small>
      </div>
    </div>
  )
}
