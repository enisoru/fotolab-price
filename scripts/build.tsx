import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { renderToStaticMarkup } from 'react-dom/server';
import { FilmPriceListView } from '../nextjs/film-price/FilmPriceListView';
import { buildFilmPriceData } from '../nextjs/film-price/price-data';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const dist = join(root, 'dist');
const filmPrice = join(root, 'nextjs/film-price');
const readText = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const readFixture = (name: string) => readText(join(root, 'data/raw', `${name}.json`));

const data = buildFilmPriceData({
  development: readFixture('development'),
  scan: readFixture('scan'),
  developmentScan: readFixture('development-scan'),
});

const html = readText(join(src, 'index.html'))
  .replace('<!--{{HEADER}}-->', () => readText(join(src, 'partials/header.html')))
  .replace('<!--{{PRICE}}-->', () => renderToStaticMarkup(<FilmPriceListView data={data} previewSearch />))
  .replace('<!--{{FOOTER}}-->', () => readText(join(src, 'partials/footer.html')));

mkdirSync(dist, { recursive: true });
writeFileSync(join(dist, 'index.html'), html, 'utf8');
for (const name of ['styles.css', 'chrome.css', 'app.js', 'robots.txt']) {
  writeFileSync(join(dist, name), readText(join(src, name)), 'utf8');
}
writeFileSync(join(dist, 'film-price.css'), readText(join(filmPrice, 'film-price.css')), 'utf8');
buildSync({
  entryPoints: [join(filmPrice, 'price-navigation.ts')],
  outfile: join(dist, 'price-navigation.js'),
  format: 'esm',
  target: 'es2022',
  platform: 'browser',
});

function copyAssets(from: string, to: string) {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const source = join(from, entry.name);
    const destination = join(to, entry.name);
    if (entry.isDirectory()) copyAssets(source, destination);
    else copyFileSync(source, destination);
  }
}

copyAssets(join(src, 'assets'), join(dist, 'assets'));
console.log('Прайс собран из JSON: dist/index.html');
