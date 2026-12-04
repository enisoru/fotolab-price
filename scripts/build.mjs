import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const dist = join(root, 'dist');
const readData = (name) => JSON.parse(readFileSync(join(root, 'data/raw', `${name}.json`), 'utf8').replace(/^\uFEFF/, ''));

// Порядок процессов, подписи и сроки опубликованы в PDF-прейскуранте.
const processes = new Map([
  [1, { title: 'C-41, цветные негативы', time: '1–3 часа' }],
  [3, { title: 'ECN-2, цветная киноплёнка', time: '1 сутки' }],
  [4, { title: 'C-41*, киноплёнка', time: '1 сутки' }],
  [2, { title: 'D-76, ЧБ негативы', time: '1 сутки' }],
]);
const formats = new Map([
  ['135', '135'], ['120', '120'], ['220', '220'],
  ['9x12', '9×12 см (4×5″)'], ['13x18', '13×18 см (5×7″)'],
]);
const fileTypes = new Map([[1, 'JPG'], [2, 'TIFF 8 bit'], [3, 'TIFF 16 bit']]);
const scanSizes = ['20x30', '40x60'];
const priceFormat = new Intl.NumberFormat('ru-RU');
const pdfUrl = 'https://fotolab.ru/api/price/view';

function esc(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function tariff(item, option) {
  const process = item.FilmType.FilmTypeId;
  const format = item.FilmFormat.Title;
  const price = item.Pricing?.Price;
  if (!processes.has(process) || !formats.has(format) || !Number.isFinite(price) || price < 0 || !option) {
    throw new Error(`Проверьте параметры тарифа: ${item.Title} (${process}, ${format}, ${price})`);
  }
  return { process, format, price, ...option };
}

function scanOption(item) {
  const { FilmScanQualityId, Title } = item.FilmScanQuality;
  const file = fileTypes.get(FilmScanQualityId);
  const size = Title.match(/^(20x30|40x60)\b/i)?.[0].toLowerCase();
  if (!file || !size) throw new Error(`Неизвестный вариант сканирования: ${Title}`);
  return { file, column: size };
}

const development = readData('development').map((item) => {
  const column = { 1: 'standard', 2: 'push', 3: 'pull' }[item.ProcessId];
  return tariff(item, column && { column });
});
const scanOptions = new Map();
const scanning = readData('scan').map((item) => {
  const option = scanOption(item);
  const entry = tariff(item, option);
  scanOptions.set(`${entry.process}/${entry.format}/${item.FormatId}`, option);
  return entry;
});
const packages = readData('development-scan').map((item) => {
  const key = `${item.FilmType.FilmTypeId}/${item.FilmFormat.Title}/${item.ScanFormatId}`;
  return tariff(item, scanOptions.get(key));
});

function groupBy(entries, keyOf) {
  const groups = new Map();
  for (const entry of entries) {
    const key = keyOf(entry);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
  return [...groups.values()];
}

// Если есть цена только для одного из двух вариантов, сохраняем её в таблице.
function priceRows(entries, columns) {
  return groupBy(entries, ({ process, format }) => `${process}/${format}`).map((group) => {
    const { process, format } = group[0];
    const prices = new Map();
    for (const { column, price } of group) {
      if (prices.has(column) && prices.get(column) !== price) {
        throw new Error(`Несколько цен для одного тарифа: ${process}/${format}/${column}`);
      }
      prices.set(column, price);
    }
    return { process, format, prices: columns.map((column) => prices.get(column)) };
  });
}

function mergeFormats(rows, groupKey) {
  return groupBy(rows, (row) => JSON.stringify([groupKey(row), row.prices])).map((group) => ({
    ...group[0],
    formats: [...formats.keys()].filter((format) => group.some((row) => row.format === format)),
  }));
}

function formatLabel(values) {
  const roll = values.filter((format) => ['135', '120', '220'].includes(format)).join(' / ');
  const sheet = values.filter((format) => !['135', '120', '220'].includes(format)).map((format) => formats.get(format));
  return [roll, ...sheet].filter(Boolean).join(', ');
}

function processRows(entries, columns) {
  const rows = priceRows(entries, columns);
  return [...processes.keys()].flatMap((process) => {
    return mergeFormats(rows.filter((row) => row.process === process), () => process);
  });
}

function scanRows(file) {
  const rows = priceRows(scanning.filter((entry) => entry.file === file), scanSizes);
  const byFilm = [...formats.keys()].flatMap((format) => {
    const formatRows = rows.filter((row) => row.format === format);
    return groupBy(formatRows, (row) => JSON.stringify(row.prices)).map((group) => ({
      ...group[0],
      processIds: [...processes.keys()].filter((id) => group.some((row) => row.process === id)),
    }));
  });
  return mergeFormats(byFilm, (row) => row.processIds);
}

const scanHead = [
  { title: 'Стандарт', detail: '2047×3090 px', numeric: true },
  { title: 'Премиум', detail: '4492×6774 px', numeric: true },
];

function priceTable(label, headings, rows) {
  const header = headings.map(({ title, detail, numeric }) => (
    `<th scope="col"${numeric ? ' class="num"' : ''}>${esc(title)}${detail ? `<span>${esc(detail)}</span>` : ''}</th>`
  )).join('');
  return `
    <div class="table-wrap" data-price-table>
      <table class="price-table">
        <caption class="visually-hidden">${esc(label)}</caption>
        <thead><tr>${header}</tr></thead>
        <tbody>
          ${rows.join('\n          ')}
        </tbody>
      </table>
    </div>`;
}

const priceCells = (prices) => prices.map((price) => `<td class="num">${price == null ? '—' : priceFormat.format(price)}</td>`).join('');
const rowLabel = (title, detail = '') => `<th scope="row"><span class="process-name">${esc(title)}</span>${detail ? `<span class="process-time">${esc(detail)}</span>` : ''}</th>`;

function packageTable(file) {
  const rows = processRows(packages.filter((entry) => entry.file === file), scanSizes).map(({ process, formats, prices }) => {
    const { title, time } = processes.get(process);
    return `<tr>${rowLabel(title, `${formatLabel(formats)} · ${time}`)}${priceCells(prices)}</tr>`;
  });
  return priceTable(`Проявка + сканирование, ${file}`, [{ title: 'Процесс', detail: file }, ...scanHead], rows);
}

function developmentTable(isStandard) {
  const columns = isStandard ? ['standard'] : ['push', 'pull'];
  const headings = isStandard ? ['Стоимость, ₽'] : ['PUSH, ₽', 'PULL, ₽'];
  const rows = processRows(development.filter((entry) => columns.includes(entry.column)), columns).map(({ process, formats, prices }) => {
    const { title, time } = processes.get(process);
    return `<tr>${rowLabel(title, isStandard ? time : '')}<td>${esc(formatLabel(formats))}</td>${priceCells(prices)}</tr>`;
  });
  return priceTable(isStandard ? 'Только проявка фотоплёнки' : 'Доплата за PUSH / PULL', [
    { title: 'Процесс' }, { title: 'Тип плёнки' }, ...headings.map((title) => ({ title, numeric: true })),
  ], rows);
}

function scanningTable(file) {
  const rows = scanRows(file).map(({ formats, prices, processIds }) => {
    const processNames = processIds.map((id) => processes.get(id).title).join(' / ');
    const details = [];
    if (file === 'JPG' && formats.every((format) => format === '135' || format === '120')) {
      details.push('Сканирование плёнки целиком (нерезанная), 1–3 часа');
    }
    if (processIds.length < processes.size) details.push(processNames);
    return `<tr data-search-terms="${esc(processNames)}">${rowLabel(formatLabel(formats), details.join(' · '))}${priceCells(prices)}</tr>`;
  });
  if (file === 'JPG') {
    rows.push(`<tr>${rowLabel('Покадровое сканирование')}<td colspan="2"><a class="text-link" href="${pdfUrl}#page=1">Цены в PDF</a></td></tr>`);
  }
  return priceTable(`Только сканирование, ${file}`, [{ title: 'Тип плёнки', detail: file }, ...scanHead], rows);
}

const tableDetails = (title, content) => `<details class="price-details"><summary>${esc(title)}</summary>${content}</details>`;
const sectionHead = (title, lead = '') => `<header class="section-head"><h2 class="section-title">${esc(title)}</h2>${lead ? `<p class="section-lead">${esc(lead)}</p>` : ''}</header>`;
const notesList = (items) => `<ul class="notes">${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>`;
const c41Note = '<p class="footnote">* Во избежание загрязнения автоматической проявочной машины мы проявляем киноплёнки с процессом C-41 отдельно от всех фотоплёнок, методом ручной проявки.</p>';
const tiffTypes = [...fileTypes.values()].filter((file) => file !== 'JPG');

const sections = `
  <section class="price-section" id="dev-scan">
    ${sectionHead('Проявка + сканирование')}
    ${packageTable('JPG')}
    ${tableDetails('Тарифы с TIFF 8 bit и TIFF 16 bit', tiffTypes.map(packageTable).join(''))}
    <div class="notes-block">
      <p class="section-lead">Без претензий принимаются плёнки с истёкшим сроком годности и в неоригинальных кассетах.</p>
      ${notesList(['Срочное сканирование: +50% к стоимости.', 'Срочная проявка только для C-41: +50% к стоимости.'])}
      ${c41Note}
      <h3 class="extra-title">Дополнительные услуги</h3>
      <ul class="notes">
        <li>Упаковка плёнки в принт-файл: +105 руб.</li>
        <li>Упаковка плёнки в рулонный сливер: +42 руб.</li>
        <li><a class="text-link" href="#push-pull">Доплата за PUSH / PULL</a></li>
      </ul>
    </div>
  </section>

  <section class="price-section" id="dev">
    ${sectionHead('Только проявка фотоплёнки')}
    ${developmentTable(true)}
    <div class="notes-block">
      <h3 class="extra-title">Дополнительные услуги</h3>
      <details class="price-details" id="push-pull"><summary>Доплата за PUSH / PULL</summary>${developmentTable(false)}</details>
      ${notesList(['Срочное выполнение только для C-41: +50% к стоимости.'])}
      <p class="footnote">Мы относимся к вашим фотоплёнкам с предельной аккуратностью, тем не менее, при наступлении форс-мажорных обстоятельств, приведших к порче вашей фотоплёнки, лаборатория компенсирует только стоимость катушки такой же не отснятой фотоплёнки.</p>
      ${c41Note}
    </div>
  </section>

  <section class="price-section" id="scan">
    ${sectionHead('Только сканирование фотоплёнки', 'Оборудование: сканер Noritsu HS-1800')}
    ${scanningTable('JPG')}
    ${tableDetails('Тарифы с TIFF 8 bit и TIFF 16 bit', tiffTypes.map(scanningTable).join(''))}
    <div class="notes-block">
      ${notesList(['Срочность: +50%.'])}
      <h3 class="extra-title">Важная информация</h3>
      ${notesList(['Минимальный отрезок плёнки тип 135: 3 кадра.', 'Минимальный отрезок плёнки тип 120: 2 кадра.'])}
      <p class="footnote">Если плёнка нарезана на отрезки меньшей длины, см. раздел <a class="text-link" href="${pdfUrl}#page=2">«Сканирование плёнок по 1 кадру»</a>.</p>
    </div>
    <div class="callouts">
      <p class="callout callout--text">Сроки исполнения могут изменяться в зависимости от загруженности лаборатории</p>
      <p class="callout callout--mark">Хранение проявленных фотоплёнок — 30 календарных дней</p>
    </div>
  </section>`;

const readSource = (name) => readFileSync(join(src, name), 'utf8').replace(/\r\n/g, '\n');
const html = readSource('index.html')
  .replace('<!--{{HEADER}}-->', () => readSource('partials/header.html'))
  .replace('<!--{{SECTIONS}}-->', () => sections)
  .replace('<!--{{FOOTER}}-->', () => readSource('partials/footer.html'));

mkdirSync(dist, { recursive: true });
writeFileSync(join(dist, 'index.html'), html, 'utf8');
for (const name of ['styles.css', 'chrome.css', 'app.js', 'robots.txt']) {
  writeFileSync(join(dist, name), readSource(name), 'utf8');
}

function copyAssets(from, to) {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const source = join(from, entry.name);
    const destination = join(to, entry.name);
    if (entry.isDirectory()) copyAssets(source, destination);
    else copyFileSync(source, destination);
  }
}

copyAssets(join(src, 'assets'), join(dist, 'assets'));
console.log(`Прайс собран из ${development.length + scanning.length + packages.length} тарифов: dist/index.html`);
