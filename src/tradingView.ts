export const layoutKey = 'meridian.tradingview.layout.v1'
export const tradingView = 'https://it.tradingview.com'

// Keep only a first-party layout address. Never persist tracking parameters,
// symbol/interval overrides, fragments or a link to an authentication flow.
export function layoutAddress(input: string) {
  const match =
    /^https:\/\/((?:www\.|it\.)?tradingview\.com)\/chart\/([a-z0-9_-]{1,64})\/?(?:[?#]\S*)?$/i.exec(
      input.trim(),
    )
  return match ? `https://${match[1].toLowerCase()}/chart/${match[2]}/` : ''
}

export function savedLayout() {
  try {
    return layoutAddress(localStorage.getItem(layoutKey) ?? '')
  } catch {
    return ''
  }
}
