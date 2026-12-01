// PACK Extension: Content Script
// Runs on every page at document_idle. Detects fashion product pages and
// extracts product metadata without modifying the DOM or injecting UI.

(function () {
  'use strict'

  // ── Signal 1: JSON-LD Product schema ─────────────────────────────────────

  function extractFromJsonLd() {
    const scripts = document.querySelectorAll('script[type="application/ld+json"]')
    for (const script of scripts) {
      try {
        const data = JSON.parse(script.textContent)
        const nodes = Array.isArray(data) ? data : [data]
        for (const node of nodes) {
          // Handle @graph containers
          const items = node['@graph'] ? node['@graph'] : [node]
          for (const item of items) {
            if (item['@type'] === 'Product' || item['@type']?.includes?.('Product')) {
              const offers = item.offers || item.Offers || {}
              const offerNode = Array.isArray(offers) ? offers[0] : offers
              return {
                matched: true,
                name: item.name || '',
                image: Array.isArray(item.image) ? item.image[0] : item.image || '',
                price: offerNode.price || offerNode.lowPrice || '',
                brand: item.brand?.name || item.brand || '',
                currency: offerNode.priceCurrency || 'USD',
              }
            }
          }
        }
      } catch {
        // Malformed JSON — skip
      }
    }
    return { matched: false }
  }

  // ── Signal 2: Open Graph meta tags ───────────────────────────────────────

  function getMeta(property) {
    const el =
      document.querySelector(`meta[property="${property}"]`) ||
      document.querySelector(`meta[name="${property}"]`)
    return el ? (el.getAttribute('content') || '').trim() : ''
  }

  function extractFromOpenGraph() {
    const ogType = getMeta('og:type').toLowerCase()
    const isProduct = ogType === 'product' || ogType === 'og:product'
    if (!isProduct) return { matched: false }
    return {
      matched: true,
      name: getMeta('og:title') || getMeta('product:name') || '',
      image: getMeta('og:image') || '',
      price: getMeta('product:price:amount') || getMeta('og:price:amount') || '',
      currency: getMeta('product:price:currency') || getMeta('og:price:currency') || 'USD',
      brand: getMeta('og:site_name') || '',
    }
  }

  // ── Signal 3: Fashion domain list ────────────────────────────────────────

  const FASHION_DOMAINS = [
    'zara', 'asos', 'hm.com', 'dior', 'netaporter', 'net-a-porter',
    'revolve', 'shopbop', 'farfetch', 'ssense', 'matchesfashion',
    'selfridges', 'nordstrom', 'bloomingdales', 'anthropologie',
    'freepeople', 'urbanoutfitters', 'mango', 'cos.com', 'arket',
    'uniqlo', 'lululemon', 'nike.com', 'adidas', 'newbalance',
    'converse', 'vans.com', 'losangelesapparel', 'shein',
    'prettylittlething', 'fashionnova', 'reformation', 'everlane',
    'aritzia', 'abercrombie', 'hollister', 'forever21', 'express',
    'bananarepublic', 'jcrew', 'madewell', 'patagonia', 'allbirds',
    'sezane', 'rouje', 'sandro', 'maje', 'bash.com', 'ami', 'ba-sh',
    'isabelmarant', 'jacquemus', 'ganni', 'staud', 'rag-bone',
    'ragandbone', 'theory', 'vince', 'equipment', 'frame', 'veronicabeard',
    'aliceandolivia', 'zimmermann', 'ajeworld', 'faithfullthebrand',
    'realisationpar', 'loefflerrandall', 'khaite', 'toteme',
    'wardrobenyc', 'therow', 'bottega', 'prada', 'gucci', 'loewe',
    'celine', 'ysl.com', 'valentino', 'burberry', 'coach', 'katespade',
    'toryburch', 'michaelkors', 'longchamp', 'mulberry', 'strathberry',
    'polene', 'mansurgavriel', 'byfarshoes', 'simonmiller', 'mlouye',
    'cultgaia', 'nanushka', 'standstudio', 'remain', 'holzweiler',
    'rotate', 'gestuz', 'secondfemale', 'soeur-paris', 'shopbash',
    'ssqrd',
  ]

  function isFashionDomain() {
    const host = window.location.hostname.toLowerCase()
    return FASHION_DOMAINS.some((d) => host.includes(d))
  }

  // ── Signal 4: Add to cart button ─────────────────────────────────────────

  function hasAddToCartButton() {
    const buttons = document.querySelectorAll('button, [role="button"], input[type="submit"]')
    const pattern = /add\s+to\s+(cart|bag)|buy\s+now/i
    for (const btn of buttons) {
      if (pattern.test(btn.textContent) || pattern.test(btn.value || '')) {
        return true
      }
    }
    return false
  }

  // ── Best-effort product image extraction ─────────────────────────────────

  function findBestProductImage() {
    // Prefer OG image, then largest image on page
    const ogImg = getMeta('og:image')
    if (ogImg) return ogImg

    const imgs = [...document.querySelectorAll('img')]
    let best = null
    let bestArea = 0
    for (const img of imgs) {
      const area = img.naturalWidth * img.naturalHeight
      if (area > bestArea && img.src && !img.src.includes('logo') && !img.src.includes('icon')) {
        bestArea = area
        best = img
      }
    }
    return best?.src || ''
  }

  // ── Main detection logic ──────────────────────────────────────────────────

  function detect() {
    const jsonLd = extractFromJsonLd()
    const og = extractFromOpenGraph()
    const isFashion = isFashionDomain()
    const hasCart = hasAddToCartButton()

    // Count matched signals (need at least 2)
    let matchCount = 0
    if (jsonLd.matched) matchCount++
    if (og.matched) matchCount++
    if (isFashion) matchCount++
    if (hasCart) matchCount++

    if (matchCount < 2) {
      chrome.runtime.sendMessage({ type: 'NO_PRODUCT' })
      document.getElementById('pack-float-btn')?.remove()
      return false
    }

    // Merge data with priority: JSON-LD > OG > page fallbacks
    const name =
      jsonLd.name || og.name ||
      document.querySelector('h1')?.textContent?.trim() ||
      document.title

    const image =
      jsonLd.image || og.image || findBestProductImage()

    const price = jsonLd.price || og.price || ''
    const brand = jsonLd.brand || og.brand || ''
    const currency = jsonLd.currency || og.currency || 'USD'

    chrome.runtime.sendMessage({
      type: 'PRODUCT_DETECTED',
      data: {
        url: window.location.href,
        name: name.trim(),
        image,
        price,
        brand,
        currency,
      },
    })

    injectFloatingButton()
    return true
  }

  // ── Auth bridge relay ────────────────────────────────────────────────────
  // The PACK web app posts PACK_EXTENSION_AUTH to its own window.
  // This content script (which runs on every page, including /auth/extension-login)
  // picks it up and forwards it to the background service worker, which writes
  // the token to chrome.storage.local. The sidepanel listens to storage changes.
  // Only PACK's own site may do this: otherwise any page could sign the
  // extension into someone else's account.

  window.addEventListener('message', (event) => {
    if (event.source !== window) return
    if (!PACK_CONFIG.authOrigins.includes(event.origin)) return
    if (event.data?.type === 'PACK_EXTENSION_AUTH' && typeof event.data?.token === 'string') {
      chrome.runtime.sendMessage({
        type: 'STORE_TOKEN',
        token: event.data.token,
      })
    }
  })

  // ── Floating trigger button ───────────────────────────────────────────────
  // Injected directly into the page DOM on product detection — same pattern
  // as Phia. Lets users open the PACK panel without touching the toolbar icon.

  function injectFloatingButton() {
    if (document.getElementById('pack-float-btn')) return

    const btn = document.createElement('div')
    btn.id = 'pack-float-btn'
    btn.setAttribute('role', 'button')
    btn.setAttribute('aria-label', 'Check this with PACK')

    // Just the PACK mark, no box: ink on light pages, cream when the system is in dark mode.
    // A soft halo in the opposite colour keeps it readable over product photos.
    const darkScheme = window.matchMedia?.('(prefers-color-scheme: dark)')
    btn.innerHTML = `
      <div style="
        position: fixed;
        bottom: 80px;
        right: 16px;
        width: 36px;
        height: 36px;
        cursor: pointer;
        z-index: 999999;
        user-select: none;
        transition: transform 0.15s ease;
      ">
        <img alt="" width="36" height="36" style="
          display: block;
          width: 36px;
          height: 36px;
          pointer-events: none;
        ">
      </div>
    `

    const inner = btn.firstElementChild
    const mark = inner.querySelector('img')
    const paintMark = () => {
      const dark = !!darkScheme?.matches
      mark.src = chrome.runtime.getURL(dark ? 'icons/mark-cream.png' : 'icons/mark-ink.png')
      mark.style.filter = dark
        ? 'drop-shadow(0 0 1.5px rgba(26,26,24,0.9))'
        : 'drop-shadow(0 0 1.5px rgba(255,255,255,0.95))'
    }
    paintMark()
    darkScheme?.addEventListener?.('change', paintMark)
    inner.addEventListener('mouseenter', () => { inner.style.transform = 'scale(1.07)' })
    inner.addEventListener('mouseleave', () => { inner.style.transform = 'scale(1)' })

    btn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'OPEN_PANEL' })
    })

    document.body.appendChild(btn)
  }

  // ── When to look ─────────────────────────────────────────────────────────
  // Many shops build the page with JavaScript, so product details can arrive
  // after load: look a few times before settling on "no product".
  // They also move between pages without reloading (listing, then product), so
  // watch the address and look again whenever it changes.
  let attempt = 0

  function detectWithRetries() {
    const found = detect()
    const delays = [1500, 4000]
    if (!found && attempt < delays.length) setTimeout(detectWithRetries, delays[attempt++])
  }

  function start() {
    attempt = 0
    setTimeout(detectWithRetries, 300)
  }

  let lastUrl = location.href
  setInterval(() => {
    if (location.href === lastUrl) return
    lastUrl = location.href
    start()
  }, 1000)

  if (document.readyState === 'complete') start()
  else window.addEventListener('load', start)

  // ── Toolbar icon colour ──────────────────────────────────────────────────
  // Chrome can't swap an extension's toolbar icon for dark mode by itself, and
  // the service worker can't see the colour scheme, so pages report it
  const schemeQuery = window.matchMedia?.('(prefers-color-scheme: dark)')
  const reportScheme = () => {
    try {
      chrome.runtime.sendMessage({ type: 'COLOR_SCHEME', dark: !!schemeQuery?.matches })
    } catch { /* extension was reloaded; this page's script is stale */ }
  }
  reportScheme()
  schemeQuery?.addEventListener?.('change', reportScheme)
})()
