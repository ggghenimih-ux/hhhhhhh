import { writeFileSync } from 'node:fs';

const SITE = 'https://www.outilsreparationgsm.tn';
const PROJECT = 'outils-reparation';
const API = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/products`;
const OUT = 'public/sitemap.xml';

const esc = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
   .replace(/"/g, '&quot;').replace(/'/g, '&apos;');

async function fetchProducts() {
  const items = [];
  let pageToken = '';
  do {
    const params = new URLSearchParams({ pageSize: '300' });
    for (const f of ['slug', 'isActive', 'updatedAt']) params.append('mask.fieldPaths', f);
    if (pageToken) params.set('pageToken', pageToken);
    const res = await fetch(`${API}?${params}`);
    if (!res.ok) throw new Error(`Firestore HTTP ${res.status}`);
    const data = await res.json();
    for (const d of data.documents ?? []) {
      const f = d.fields ?? {};
      const slug = f.slug?.stringValue;
      if (!slug || f.isActive?.booleanValue === false) continue;
      items.push({ slug, lastmod: f.updatedAt?.stringValue?.slice(0, 10) });
    }
    pageToken = data.nextPageToken ?? '';
  } while (pageToken);
  return items;
}

try {
  const products = await fetchProducts();
  if (products.length === 0) throw new Error('no products returned');

  const urls = [
    { loc: `${SITE}/`, priority: '1.0' },
    { loc: `${SITE}/products`, priority: '0.8' },
    ...products.map((p) => ({
      loc: `${SITE}/product/${encodeURIComponent(p.slug)}`,
      lastmod: p.lastmod,
      priority: '0.7',
    })),
  ];

  const body = urls
    .map(
      (u) =>
        `  <url>\n    <loc>${esc(u.loc)}</loc>\n` +
        (u.lastmod ? `    <lastmod>${u.lastmod}</lastmod>\n` : '') +
        `    <priority>${u.priority}</priority>\n  </url>`
    )
    .join('\n');

  writeFileSync(
    OUT,
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`
  );
  console.log(`sitemap: ${urls.length} URLs written`);
} catch (e) {
  console.warn(`sitemap: skipped (${e.message}), existing file kept`);
}
