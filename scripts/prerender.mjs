// Après "vite build" : une page HTML par produit (nom, prix, JSON-LD) pour Google.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const SITE = 'https://www.outilsreparationgsm.tn';
const API = 'https://firestore.googleapis.com/v1/projects/outils-reparation/databases/(default)/documents/products';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Valeur Firestore REST -> valeur JS
export const decode = (v = {}) => {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, decode(x)]));
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(decode);
  return undefined;
};

const text = (v) => (typeof v === 'string' ? v : v?.fr || v?.ar || v?.en || '');

export function render(template, p) {
  const name = text(p.name);
  const price = typeof p.priceTND === 'number' ? p.priceTND : p.price;
  const desc = (text(p.shortDescription) || text(p.description) || name).replace(/\s+/g, ' ').slice(0, 300);
  const url = `${SITE}/product/${encodeURIComponent(p.slug)}`;
  const img = p.image || p.images?.[0] || '/logo.jpg';
  const image = img.startsWith('data:') ? `${SITE}/logo.jpg` : new URL(img, SITE).href;
  const hasPrice = typeof price === 'number' && price > 0;

  const ld = {
    '@context': 'https://schema.org', '@type': 'Product', name, description: desc, image, sku: p.id,
    ...(hasPrice && { offers: { '@type': 'Offer', priceCurrency: 'TND', price: price.toFixed(3), url,
      availability: `https://schema.org/${p.isOutOfStock === true ? 'OutOfStock' : 'InStock'}` } }),
  };
  const title = esc(`${name}${hasPrice ? ` - ${price.toFixed(3)} DT` : ''} | Outils Réparation GSM`);

  const head = `<link rel="canonical" href="${esc(url)}" />
<script type="application/ld+json" id="product-json-ld">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
</head>`;
  const body = `<div id="root"><h1>${esc(name)}</h1>${hasPrice ? `<p>${price.toFixed(3)} DT</p>` : ''}<img src="${esc(image)}" alt="${esc(name)}" width="300" /><p>${esc(desc)}</p></div>`;

  const meta = (html, attr, key, value) =>
    html.replace(new RegExp(`(<meta ${attr}="${key}" content=")[^"]*(")`), (_, a, b) => a + value + b);

  let html = template.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${title}</title>`);
  html = meta(html, 'name', 'description', esc(desc));
  html = meta(html, 'property', 'og:title', title);
  html = meta(html, 'property', 'og:description', esc(desc));
  html = meta(html, 'property', 'og:url', esc(url));
  html = meta(html, 'property', 'og:image', esc(image));
  return html.replace('</head>', () => head).replace('<div id="root"></div>', () => body);
}

async function main() {
  const template = readFileSync('dist/index.html', 'utf8');
  let pageToken = '', count = 0;
  do {
    const res = await fetch(`${API}?pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`);
    if (!res.ok) throw new Error(`Firestore HTTP ${res.status}`);
    const data = await res.json();
    for (const d of data.documents ?? []) {
      const p = { ...decode({ mapValue: { fields: d.fields } }), id: d.name.split('/').pop() };
      if (!p.slug || p.isActive === false || /[\/\\]|^\.+$/.test(p.slug) || !text(p.name)) continue;
      mkdirSync(`dist/product/${p.slug}`, { recursive: true });
      writeFileSync(`dist/product/${p.slug}/index.html`, render(template, p));
      count++;
    }
    pageToken = data.nextPageToken ?? '';
  } while (pageToken);
  console.log(`prerender: ${count} product pages`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => console.warn(`prerender: skipped (${e.message})`));
}
