import { generateVAPIDKeys, sendNotification, type PushSubscription } from 'web-push'
import { sql } from './db.ts'

// Only the browser push services we support. A subscription cannot direct
// the server to an arbitrary destination. web-push does not follow redirects.
export function validEndpoint(url: unknown): url is string {
  return (
    typeof url === 'string' &&
    url.length <= 1800 &&
    /^https:\/\/(?:web\.push\.apple\.com\/|fcm\.googleapis\.com\/(?:fcm\/send|wp)\/|updates\.push\.services\.mozilla\.com\/wpush\/v[12]\/)[\w:-]+$/.test(
      url,
    )
  )
}
export function validDevice(sub: PushSubscription) {
  const keys = sub?.keys
  return (
    validEndpoint(sub?.endpoint) &&
    typeof keys?.auth === 'string' &&
    typeof keys?.p256dh === 'string' &&
    /^[a-zA-Z0-9_-]{22}$/.test(keys.auth) &&
    /^[a-zA-Z0-9_-]{87}$/.test(keys.p256dh)
  )
}
async function keys() {
  const query = `select public_key as "publicKey", private_key as "privateKey" from meridian_push_keys where singleton`
  type Pair = ReturnType<typeof generateVAPIDKeys>
  const [cached] = await sql<Pair>(query)
  if (cached) return cached
  const pair = generateVAPIDKeys()
  await sql('insert into meridian_push_keys values (true,$1,$2) on conflict do nothing', [
    pair.publicKey,
    pair.privateKey,
  ])
  return (await sql<Pair>(query))[0]
}
export async function publicKey() {
  return (await keys()).publicKey
}
export async function register(owner: string, sub: PushSubscription) {
  if (!validDevice(sub)) return false
  const rows = await sql(
    `insert into meridian_push_devices (owner,endpoint,slot,auth,p256dh)
    select $1,$2,i,$3,$4 from generate_series(1,8) i
    where not exists (select 1 from meridian_push_devices where owner=$1 and slot=i)
    order by i limit 1 on conflict do nothing returning slot`,
    [owner, sub.endpoint, sub.keys.auth, sub.keys.p256dh],
  )
  if (rows.length) return true
  return (
    (
      await sql(
        'select slot from meridian_push_devices where owner=$1 and endpoint=$2 and auth=$3 and p256dh=$4',
        [owner, sub.endpoint, sub.keys.auth, sub.keys.p256dh],
      )
    ).length > 0
  )
}
export async function remove(owner: string, endpoint: string) {
  await sql('delete from meridian_push_devices where owner=$1 and endpoint=$2', [owner, endpoint])
}
export async function notifyOwner(owner: string) {
  const devices = await sql<{ endpoint: string; auth: string; p256dh: string }>(
    'select endpoint,auth,p256dh from meridian_push_devices where owner=$1',
    [owner],
  )
  if (!devices.length) return 0
  const pair = await keys()
  const results = await Promise.allSettled(
    devices.map(async ({ endpoint, auth, p256dh }) => {
      if (!validEndpoint(endpoint)) return false
      try {
        await sendNotification({ endpoint, keys: { auth, p256dh } }, 'meridian-update', {
          TTL: 3600,
          timeout: 5000,
          urgency: 'normal',
          topic: 'meridian-intelligence',
          vapidDetails: { ...pair, subject: 'https://meridian-holding.apps.grok.bot' },
        })
        return true
      } catch (e) {
        if ([404, 410].includes((e as { statusCode: number }).statusCode)) await remove(owner, endpoint)
        return false
      }
    }),
  )
  return results.filter((r) => r.status === 'fulfilled' && r.value).length
}
