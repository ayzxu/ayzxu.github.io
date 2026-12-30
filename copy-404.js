/* GitHub Pages needs a real file for every shareable window. Read the
   same inventory as React, including document slugs, via Vite's TS and
   asset transforms. No HTTP server is started. */
import { createServer } from 'vite';
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const SITE = 'https://andyxu.dev';

const descriptions = {
  projects: 'Explore Andy Xu’s projects in AI, computer vision, games and web graphics.',
  about: 'My path from San Jose to Carnegie Mellon, IBM and applied AI at Mercor.',
  resume: 'Andy Xu’s résumé, including experience, education, projects and technical skills.',
  chess: 'Play a chess engine trained on my own Chess.com games, right down to my mistakes.',
  writings: 'Essays on chess engines, astronomy, building a Macintosh in the browser and shipping AI.',
  fun: 'Browse my artwork, volleyball clips and lifting videos.',
  cmu: 'Wander Carnegie Mellon in 3D, paint the Fence and play games across campus.',
  derby: 'Race a kart around Carnegie Mellon in Desktop Derby.',
  asteroids: 'Follow today’s near-Earth asteroids using NASA close approaches and JPL orbital data.',
};

async function pages() {
  const vite = await createServer({
    configFile: false, appType: 'custom',
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const { WINDOW_META, routeForWindow } = await vite.ssrLoadModule('/src/components/windowConfig.ts');
    const { projects } = await vite.ssrLoadModule('/src/data/projects.ts');
    const { writings } = await vite.ssrLoadModule('/src/data/writings.ts');
    const routes = [
      { path: 'desktop', title: 'Desktop' },
      { path: 'orbit', title: 'Orbit' },
    ];
    for (const [id, meta] of Object.entries(WINDOW_META)) {
      const path = routeForWindow(id)?.slice(1);
      if (path) routes.push({ path, title: meta.title, description: descriptions[path] });
    }
    for (const project of projects) {
      routes.push({
        path: routeForWindow('project-' + project.slug).slice(1),
        title: project.title, description: project.description.split(/(?<=\.) /)[0],
      });
    }
    for (const essay of writings) {
      routes.push({
        path: routeForWindow('writing-' + essay.slug).slice(1),
        title: essay.title, description: essay.blurb,
      });
    }
    return routes;
  } finally {
    await vite.close();
  }
}

function escapeHtml(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

const distPath = join(__dirname, 'dist');
const indexHtmlPath = join(distPath, 'index.html');

/* Routes that open straight into a big window: the page asks for that
   window's code (and the people's files) at once, alongside the site's own,
   instead of only once the site has loaded and started. Saves a phone a
   round of waiting on a direct visit; changes nothing else. */
const WARM = {
  cmu: 'src/windows/campus/CampusWindow.tsx',
  derby: 'src/windows/derby/DerbyWindow.tsx',
};
const PEOPLE = ['campus/people.bin.gz', 'campus/people.webp'];

const manifestPath = join(distPath, '.vite', 'manifest.json');
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : null;

/** The <link>s that start a lazily loaded module and everything it imports */
function warmLinks(entry) {
  if (!manifest || !manifest[entry]) return '';
  const loaded = new Set();
  // what the page loads anyway
  const page = manifest['index.html'];
  const skip = new Set([page?.file, ...(page?.imports ?? []).map((k) => manifest[k]?.file)]);
  const walk = (key) => {
    const chunk = manifest[key];
    if (!chunk || loaded.has(chunk.file)) return;
    loaded.add(chunk.file);
    for (const k of chunk.imports ?? []) walk(k);
  };
  walk(entry);
  const base = '/';
  const js = [...loaded].filter((f) => !skip.has(f)).map((f) => `<link rel="modulepreload" crossorigin href="${base}${f}">`);
  const people = PEOPLE.map((f) => `<link rel="preload" as="fetch" crossorigin href="${base}${f}">`);
  return [...js, ...people].join('\n    ');
}

try {
  const template = readFileSync(indexHtmlPath, 'utf8');
  writeFileSync(join(distPath, '404.html'), template);
  const urls = [SITE + '/'];

  // Only the cold start waits on this font. Avoid preloading it on game links.
  const font = template.match(/<link rel="preload"[^>]+as="font"[^>]*>/)?.[0];
  const indexHtml = font ? template.replace(font, '') : template;
  for (const { path, title, description } of await pages()) {
    if (!/^[a-z0-9-]+(?:\/[a-z0-9-]+)?$/.test(path)) throw new Error('Invalid route');
    const url = SITE + '/' + path + '/';
    const heading = escapeHtml(title + ' — Andy Xu');
    const summary = escapeHtml(description || 'Open ' + title + ' on Andy Xu’s interactive Macintosh desktop.');
    const warm = WARM[path] ? warmLinks(WARM[path]) : '';
    if (WARM[path] && !warm) throw new Error('Missing window manifest entry for ' + path);
    const html = indexHtml
      .replace(/<title>[^<]*<\/title>/, () => '<title>' + heading + '</title>')
      .replace(/(<link rel="canonical" href="|<meta property="og:url" content=")[^"]*/g, (_, prefix) => prefix + url)
      .replace(/("(?:og|twitter):title"\s+content=")[^"]*/g, (_, prefix) => prefix + heading)
      .replace(/("(?:og:|twitter:)?description"\s+content=")[^"]*/g, (_, prefix) => prefix + summary)
      .replace('</head>', () => warm + '\n  </head>');
    const dir = join(distPath, path);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), html);
    if (description) urls.push(url);
  }

  const entries = urls.map((url) => '  <url><loc>' + url + '</loc></url>').join('\n');
  writeFileSync(join(distPath, 'sitemap.xml'),
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    entries + '\n</urlset>\n');
  console.log('Built shareable window pages and a sitemap with ' + urls.length + ' URLs.');
  rmSync(join(distPath, '.vite'), { recursive: true, force: true });
} catch (error) {
  console.error('Error in postbuild (copy-404.js):', error);
  process.exit(1);
}
