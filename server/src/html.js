import fs from 'node:fs'
import path from 'node:path'

export const SITE_NAME = "Revti's Cookbook"
export const SITE_DESCRIPTION = "Home recipes from Revti's kitchen, written down to cook again and to share."

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

const fallbackTemplate = `<!doctype html><html lang="en"><head><meta charset="utf-8"><!--meta:start--><!--meta:end--></head><body><div id="root"></div></body></html>`

/** Fills the page head per address, so link previews (WhatsApp and friends) show the recipe. */
export function createRenderer(webDist) {
  let template = fallbackTemplate
  try {
    template = fs.readFileSync(path.join(webDist, 'index.html'), 'utf8')
  } catch {
    // No built frontend (tests, API-only dev): the fallback keeps the head tags testable.
  }
  const [before, rest] = template.split('<!--meta:start-->')
  const after = rest?.split('<!--meta:end-->')[1]
  if (after === undefined) throw new Error('index.html is missing the <!--meta:start--> / <!--meta:end--> markers')

  return function render({ title, description, url, image, imageType, type = 'website', noindex = false }) {
    const tags = [
      `<title>${esc(title)}</title>`,
      `<meta name="description" content="${esc(description)}">`,
      `<link rel="canonical" href="${esc(url)}">`,
      `<meta property="og:site_name" content="${esc(SITE_NAME)}">`,
      `<meta property="og:type" content="${esc(type)}">`,
      `<meta property="og:title" content="${esc(title)}">`,
      `<meta property="og:description" content="${esc(description)}">`,
      `<meta property="og:url" content="${esc(url)}">`,
      `<meta property="og:image" content="${esc(image)}">`,
      imageType ? `<meta property="og:image:type" content="${esc(imageType)}">` : '',
      `<meta name="twitter:card" content="summary_large_image">`,
      noindex ? `<meta name="robots" content="noindex">` : '',
    ]
    return before + tags.filter(Boolean).join('\n    ') + after
  }
}
