import { geoContains, geoDistance, geoGraticule, geoOrthographic, geoPath } from 'd3-geo'
import { feature } from 'topojson-client'
import type { GeometryCollection, Topology } from 'topojson-specification'
import atlas from 'world-atlas/countries-110m.json'
import { areas, continents, inArea, places } from './geography'

type Point = [number, number]
type View = { lon: number; lat: number; zoom: number }
const world = atlas as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>
const grid = geoGraticule().step([15, 15])()
const hubs = [
  '380',
  '840',
  '392',
  '076',
  '356',
  '710',
  '826',
  '036',
  '344',
  '784',
  '643',
  '156',
  '702',
  '124',
  '818',
  '484',
  '752',
  '724',
  '250',
  '276',
]
const byId = new Map(places.map((p) => [p.id, p]))
const clamp = (val: number, min: number, max: number) => Math.min(Math.max(val, min), max)
const wrap = (lon: number) => ((lon + 540) % 360) - 180
const home = { lon: 5, lat: 28, zoom: 1 }

export function planet(
  canvas: HTMLCanvasElement,
  scope: string,
  choose: (id: string) => void,
  missing: (name: string) => void,
) {
  const ctx = canvas.getContext('2d')!
  const countries = feature(world, world.objects.countries).features
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const projection = geoOrthographic().precision(0.6)
  const path = geoPath(projection, ctx)
  const texture = document.createElement('canvas')
  texture.width = texture.height = 4
  const pixels = texture.getContext('2d')!
  pixels.fillStyle = '#b1faff49'
  pixels.fillRect(0, 0, 1.25, 1.25)
  const dots = ctx.createPattern(texture, 'repeat')!
  let width = 0,
    height = 0,
    radius = 0,
    frame = 0
  let view = { ...home },
    destination: View | undefined,
    selection = scope,
    spin = false,
    last = 0
  let visible = true
  const labels: { x: number; y: number; w: number; id: string }[] = []
  const pins: { x: number; y: number; id: string }[] = []
  let weights: Map<string, number> | undefined
  function draw() {
    if (!width || !height) return
    const { lon, lat, zoom } = view
    const x = width / 2,
      y = height / 2
    radius = Math.min(x, y) * 0.91 * zoom
    projection.translate([x, y]).scale(radius).rotate([-lon, -lat])
    ctx.clearRect(0, 0, width, height)
    const circle = (cx: number, cy: number, r: number) => {
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, 2 * Math.PI)
    }
    const selected = new Set(inArea(selection).map((p) => p.id))
    const sea = ctx.createRadialGradient(x - radius * 0.3, y - radius * 0.4, 0, x, y, radius)
    sea.addColorStop(0, '#0b4760')
    sea.addColorStop(0.63, '#07263f')
    sea.addColorStop(0.96, '#061a35')
    sea.addColorStop(1, '#145979')
    circle(x, y, radius)
    ctx.fillStyle = sea
    ctx.shadowBlur = 22
    ctx.shadowColor = '#32cdff95'
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.save()
    ctx.clip()
    ctx.lineJoin = 'round'
    for (const country of countries) {
      const id = String(country.id)
      const lit = selected.has(id)
      ctx.beginPath()
      path(country)
      const weight = weights?.get(id)
      ctx.fillStyle = weights
        ? weight
          ? `hsl(172 78% ${28 + Math.sqrt(weight) * 3}%)`
          : '#11364d'
        : lit
          ? '#25b9c7'
          : byId.has(id)
            ? '#155b78'
            : '#11364d'
      ctx.fill()
      ctx.fillStyle = dots
      ctx.fill()
      ctx.lineWidth = lit ? 1.4 : 0.65
      ctx.strokeStyle = lit ? '#b6fffd' : '#52bde3a8'
      ctx.stroke()
    }
    ctx.beginPath()
    path(grid)
    ctx.strokeStyle = '#80ceff36'
    ctx.lineWidth = 0.55
    ctx.stroke()
    const shade = ctx.createLinearGradient(x - radius, y - radius, x + radius * 0.65, y + radius * 0.5)
    shade.addColorStop(0, '#44e6ff3d')
    shade.addColorStop(0.54, '#00102b05')
    shade.addColorStop(1, '#01091dc2')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, width, height)
    ctx.restore()
    circle(x, y, radius)
    ctx.strokeStyle = '#68e0ff'
    ctx.lineWidth = 1.3
    ctx.stroke()
    circle(x, y, radius + 5)
    ctx.setLineDash([1, 4])
    ctx.strokeStyle = '#79dfff85'
    ctx.stroke()
    ctx.setLineDash([])
    labels.length = 0
    pins.length = 0
    const order = [...new Set([...(weights?.keys() ?? []), selection, ...hubs, ...byId.keys()])]
    for (const id of order) {
      const p = byId.get(id)
      if (!p || geoDistance(p.point, [lon, lat]) > Math.PI / 2 - 0.015) continue
      const [px, py] = projection(p.point)!
      if (px < 0 || py < 0 || px > width || py > height) continue
      pins.push({ id, x: px, y: py })
    }
    const origin = pins.find((p) => p.id === selection)
    if (origin && !weights) {
      for (const pin of pins.slice(0, 12)) {
        const dist = Math.hypot(pin.x - origin.x, pin.y - origin.y)
        if (dist < radius * 0.32) continue
        ctx.beginPath()
        ctx.moveTo(origin.x, origin.y)
        ctx.quadraticCurveTo((origin.x + pin.x) / 2, (origin.y + pin.y) / 2 - dist * 0.38, pin.x, pin.y)
        ctx.strokeStyle = '#7af5ff66'
        ctx.lineWidth = 0.85
        ctx.stroke()
      }
    }
    for (const pin of [...pins].reverse()) {
      const active = selected.has(pin.id)
      const hot = selection === pin.id
      const weight = weights?.get(pin.id)
      const color = weight ? '#67ffcc' : hot ? '#ffc567' : active ? '#4dffcf' : '#54dcff'
      circle(pin.x, pin.y, weight ? 6 + Math.sqrt(weight) * 2 : hot ? 9 : 4)
      ctx.fillStyle = color + '44'
      ctx.fill()
      circle(pin.x, pin.y, hot ? 4.5 : 2.1)
      ctx.fillStyle = color
      ctx.fill()
      ctx.lineWidth = hot ? 1.8 : 0.6
      ctx.strokeStyle = hot ? '#fff7d7' : '#c4fbff'
      ctx.stroke()
    }
    // Suppress overlapping labels on small screens. Every venue remains available via the selectors.
    ctx.font = '600 11px "Inter Variable", sans-serif'
    for (const pin of pins) {
      if (labels.length >= (width < 550 ? 6 : 11)) break
      const weight = weights?.get(pin.id)
      if (weights && !weight) continue
      const place = byId.get(pin.id)!
      const name = weight
        ? place.name + ' · ' + weight.toLocaleString('it-IT', { maximumFractionDigits: 1 }) + '%'
        : place.city
      const w = ctx.measureText(name).width + 16
      const hot = pin.id === selection || !!weight
      const side = pin.x >= x ? 1 : -1
      const candidates = hot ? [-30, 14, -62, 46, -92, 74] : [-30, 12]
      const slot = candidates
        .flatMap((dy) =>
          [side, -side].map((dir) => ({
            left: clamp(pin.x + (dir === 1 ? 17 : -w - 17), 5, width - w - 5),
            top: clamp(pin.y + dy, 5, height - 26),
          })),
        )
        .find(
          ({ left, top }) =>
            !(left + w > width - 44 && top < 190) &&
            !labels.some((l) => left < l.x + l.w + 6 && left + w + 6 > l.x && Math.abs(l.y - top) < 27) &&
            !pins.some((p) => p.x >= left - 5 && p.x <= left + w + 5 && p.y >= top - 5 && p.y <= top + 26),
        )
      if (!slot) continue
      const { left, top } = slot
      const color = weight ? '#70ffcb' : hot ? '#ffcf85' : '#94eaff'
      ctx.strokeStyle = color + 'a3'
      ctx.lineWidth = 0.8
      ctx.beginPath()
      ctx.moveTo(pin.x, pin.y - 3)
      ctx.lineTo(left + w / 2, top + 11)
      ctx.stroke()
      ctx.beginPath()
      ctx.roundRect(left, top, w, 21, 5)
      ctx.fillStyle = '#03172aed'
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = color
      ctx.fillText(name, left + 8, top + 14)
      labels.push({ x: left, y: top, w, id: pin.id })
    }
  }
  function schedule() {
    if (!frame && visible) frame = requestAnimationFrame(tick)
  }
  function tick(time: number) {
    frame = 0
    const dt = clamp(time - last, 1, 48)
    last = time
    if (destination) {
      const dx = wrap(destination.lon - view.lon),
        dy = destination.lat - view.lat,
        dz = destination.zoom - view.zoom
      const k = 1 - Math.exp(-dt / 135)
      if (reduced.matches || Math.abs(dx) + Math.abs(dy) + 10 * Math.abs(dz) < 0.15) {
        view = destination
        destination = undefined
      } else view = { lon: wrap(view.lon + dx * k), lat: view.lat + dy * k, zoom: view.zoom + dz * k }
    } else if (spin) view.lon = wrap(view.lon + dt * 0.008)
    draw()
    if (destination || spin) schedule()
  }
  function fly(id: string) {
    selection = id
    const group = inArea(id)
    const area = areas.find((a) => a === id)
    const [lon, lat] = area
      ? continents[area]
      : group.length === 1
        ? group[0].point
        : [
            group.reduce((n, p) => n + p.point[0], 0) / group.length,
            group.reduce((n, p) => n + p.point[1], 0) / group.length,
          ]
    destination = { lon, lat, zoom: area ? 1.35 : group.length === 1 ? 2.55 : 2 }
    schedule()
  }
  const resize = new ResizeObserver(() => {
    width = canvas.clientWidth
    height = canvas.clientHeight
    const ratio = Math.min(devicePixelRatio, 2)
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    schedule()
  })
  resize.observe(canvas)
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (visible) schedule()
  })
  observer.observe(canvas)
  function hit([px, py]: Point) {
    const label = labels.find((l) => px >= l.x - 2 && px <= l.x + l.w + 2 && py >= l.y - 2 && py <= l.y + 23)
    if (label) return choose(label.id)
    if (Math.hypot(px - width / 2, py - height / 2) > radius) return
    const point = projection.invert!([px, py])
    if (!point) return
    const country = countries.find((c) => geoContains(c, point))
    const id = String(country?.id)
    const distance = (p: (typeof pins)[number]) => Math.hypot(px - p.x, py - p.y)
    const pin = pins.slice().sort((a, b) => distance(a) - distance(b))[0]
    if (pin && distance(pin) < (country ? 5 : 12)) return choose(pin.id)
    if (byId.has(id)) choose(id)
    else if (country) {
      selection = ''
      schedule()
      missing(country.properties.name)
    }
  }
  const fingers = new Map<number, Point>()
  const coords = (e: PointerEvent): Point => {
    const rect = canvas.getBoundingClientRect()
    return [e.clientX - rect.left, e.clientY - rect.top]
  }
  let start: Point | undefined
  function down(e: PointerEvent) {
    if (e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    destination = undefined
    fingers.set(e.pointerId, coords(e))
    start = fingers.size === 1 ? coords(e) : undefined
  }
  function span() {
    const [a, b] = fingers.values()
    return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]))
  }
  function move(e: PointerEvent) {
    const prev = fingers.get(e.pointerId)
    if (!prev) return
    const next = coords(e)
    if (fingers.size === 2) {
      const initial = span()
      fingers.set(e.pointerId, next)
      view.zoom = clamp((view.zoom * span()) / initial, 1, 8)
    } else {
      if (start && Math.hypot(start[0] - next[0], start[1] - next[1]) < 5) return
      start = undefined
      fingers.set(e.pointerId, next)
      view.lon = wrap(view.lon - ((next[0] - prev[0]) * 68) / radius)
      view.lat = clamp(view.lat + ((next[1] - prev[1]) * 68) / radius, -85, 85)
    }
    schedule()
  }
  let tap: Point | undefined
  function end(e: PointerEvent) {
    if (!fingers.delete(e.pointerId)) return
    tap = e.type === 'pointerup' && start ? coords(e) : undefined
    start = undefined
  }
  // Wait for WebKit's synthesized click before scrolling. Scrolling on pointerup
  // could otherwise deliver that click to a different control under the finger.
  function click() {
    if (tap) hit(tap)
    tap = undefined
  }
  function zoom(factor: number) {
    destination = { ...view, zoom: clamp((destination ?? view).zoom * factor, 1, 8) }
    schedule()
  }
  function wheel(event: WheelEvent) {
    // Keep normal scrolling and the browser's accessibility zoom available.
    if (!event.altKey || event.ctrlKey || event.metaKey || !event.deltaY) return
    event.preventDefault()
    const pixels = event.deltaY * (event.deltaMode === 0 ? 1 : 16)
    zoom(Math.exp(-clamp(pixels, -120, 120) / 300))
  }
  canvas.addEventListener('wheel', wheel, { passive: false })
  canvas.addEventListener('click', click)
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', end)
  canvas.addEventListener('pointercancel', end)
  schedule()
  return {
    fly,
    overlay(values?: Map<string, number>) {
      weights = values
      schedule()
    },
    reset() {
      destination = { ...home }
      schedule()
    },
    spin(enabled: boolean) {
      spin = enabled
      schedule()
    },
    zoom,
    dispose() {
      cancelAnimationFrame(frame)
      resize.disconnect()
      observer.disconnect()
      canvas.removeEventListener('wheel', wheel)
      canvas.removeEventListener('click', click)
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', end)
      canvas.removeEventListener('pointercancel', end)
    },
  }
}
