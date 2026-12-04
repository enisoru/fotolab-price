#!/usr/bin/env node
/**
 * Сборка статического прайс-листа FOTOLAB.
 *
 * Читает выгрузки каталога из data/raw/*.json, приводит их к таблицам
 * «как в PDF-прейскуранте» и собирает dist/index.html.
 *
 * Запуск: node scripts/build.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const paths = {
  data: join(root, 'data/raw'),
  src: join(root, 'src'),
  dist: join(root, 'dist'),
};

const read = (p) => JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const dev = read(join(paths.data, 'development.json'));
const scan = read(join(paths.data, 'scan.json'));
const devScan = read(join(paths.data, 'development-scan.json'));

/* ────────────────────────── справочники ────────────────────────── */

/** Порядок и подписи процессов — как в PDF-прейскуранте. */
const PROCESSES = [
  { id: 1, title: 'C-41, цветные негативы', time: '1–3 часа' },
  { id: 3, title: 'ECN-2, цветная киноплёнка', time: '1 сутки' },
  { id: 4, title: 'C-41*, киноплёнка', time: '1 сутки' },
  { id: 2, title: 'D-76, ч/б негативы', time: '1 сутки' },
];

const FORMAT_TITLES = {
  135: '135',
  120: '120',
  220: '220',
  '9x12': '9×12 см (4×5″)',
  '13x18': '13×18 см (5×7″)',
};

const FORMAT_ORDER = ['135', '120', '220', '9x12', '13x18'];

/** FilmScanQualityId → формат файла (в каталоге качество = размер + формат файла). */
const FILE_TYPES = { 1: 'JPG', 2: 'TIFF 8 bit', 3: 'TIFF 16 bit' };

const SIZE_TITLES = { '20x30': '20×30', '40x60': '40×60' };

/* ────────────────────────── утилиты ────────────────────────── */

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const nbsp = (s) => String(s).replace(/\u00A0/g, '&nbsp;');

/** 1150 → «1 150» (тонкий пробел). */
const money = (n) => nbsp(String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u2009'));

const formatTitle = (t) => FORMAT_TITLES[t] ?? t;

const sortFormats = (list) =>
  [...new Set(list)].sort((a, b) => FORMAT_ORDER.indexOf(a) - FORMAT_ORDER.indexOf(b));

/** Склеивает форматы: «135 / 120, 9×12 см (4×5″), 13×18 см (5×7″)». */
function mergeFormats(formats) {
  const [first, second, ...rest] = sortFormats(formats).map(formatTitle);
  if (!first) return '';
  const head = second ? `${first} / ${second}` : first;
  return [head, ...rest].join(', ');
}

/** Группирует ряды {format, price} по одинаковой цене. */
function groupByPrice(rows) {
  const buckets = new Map();
  for (const r of rows) {
    const key = String(r.price);
    if (!buckets.has(key)) buckets.set(key, { price: r.price, formats: [] });
    buckets.get(key).formats.push(r.format);
  }
  return [...buckets.values()].sort((a, b) => a.price - b.price);
}

const sizeOf = (title) => title.match(/20x30|40x60/i)?.[0]?.toLowerCase() ?? null;

/* ────────────────────────── данные ────────────────────────── */

/**
 * Индекс качества сканирования по формату заказа.
 * В devScan строка ссылается на качество через ScanFormatId,
 * который совпадает с FormatId в выгрузке сканирования.
 */
const scanIndex = new Map();
for (const it of scan) {
  scanIndex.set(it.FormatId, {
    size: sizeOf(it.FilmScanQuality.Title),
    fileType: FILE_TYPES[it.FilmScanQuality.FilmScanQualityId] ?? 'JPG',
  });
}

/** 1. Проявка + сканирование: процесс × тип плёнки → { std, prem }. */
function buildDevScanTable() {
  const groups = [];

  for (const p of PROCESSES) {
    const items = devScan.filter((x) => x.FilmType.FilmTypeId === p.id && x.Pricing?.Price != null);
    if (!items.length) continue;

    const byFormat = new Map();
    for (const it of items) {
      const q = scanIndex.get(it.ScanFormatId);
      if (!q || q.fileType !== 'JPG') continue; // пакеты «Стандарт/Премиум» — это JPG
      const fmt = it.FilmFormat.Title;
      if (!byFormat.has(fmt)) byFormat.set(fmt, {});
      byFormat.get(fmt)[q.size === '20x30' ? 'std' : 'prem'] = it.Pricing.Price;
    }

    const buckets = new Map();
    for (const [fmt, prices] of byFormat) {
      if (prices.std == null || prices.prem == null) continue;
      const key = `${prices.std}-${prices.prem}`;
      if (!buckets.has(key)) buckets.set(key, { ...prices, formats: [] });
      buckets.get(key).formats.push(fmt);
    }
    if (!buckets.size) continue;

    groups.push({
      ...p,
      rows: [...buckets.values()]
        .sort((a, b) => a.std - b.std)
        .map((b) => ({ formats: mergeFormats(b.formats), std: b.std, prem: b.prem })),
    });
  }
  return groups;
}

/** 2. Только проявка: процесс × тип плёнки → цена («Стандарт», без PUSH/PULL). */
function buildDevTable() {
  const rows = dev.filter((x) => /^Стандарт/i.test(x.Title));

  return PROCESSES.map((p) => {
    const items = rows.filter((x) => x.FilmType.FilmTypeId === p.id);
    if (!items.length) return null;
    return {
      ...p,
      rows: groupByPrice(items.map((x) => ({ format: x.FilmFormat.Title, price: x.Pricing.Price }))).map(
        (b) => ({ formats: mergeFormats(b.formats), price: b.price }),
      ),
    };
  }).filter(Boolean);
}

/** 3. Только сканирование: формат файла × тип плёнки → { std, prem }. */
function buildScanTable() {
  const byFileType = new Map();

  for (const it of scan) {
    const fileType = FILE_TYPES[it.FilmScanQuality.FilmScanQualityId] ?? 'JPG';
    const size = sizeOf(it.FilmScanQuality.Title);
    if (!size) continue;

    if (!byFileType.has(fileType)) byFileType.set(fileType, new Map());
    const byFormat = byFileType.get(fileType);
    const fmt = it.FilmFormat.Title;
    if (!byFormat.has(fmt)) byFormat.set(fmt, {});
    byFormat.get(fmt)[size === '20x30' ? 'std' : 'prem'] = it.Pricing.Price;
  }

  return ['JPG', 'TIFF 8 bit', 'TIFF 16 bit']
    .filter((ft) => byFileType.has(ft))
    .map((fileType) => {
      const buckets = new Map();
      for (const [fmt, prices] of byFileType.get(fileType)) {
        if (prices.std == null || prices.prem == null) continue;
        const key = `${prices.std}-${prices.prem}`;
        if (!buckets.has(key)) buckets.set(key, { ...prices, formats: [] });
        buckets.get(key).formats.push(fmt);
      }
      return {
        fileType,
        rows: [...buckets.values()]
          .sort((a, b) => a.std - b.std)
          .map((b) => ({ formats: mergeFormats(b.formats), std: b.std, prem: b.prem })),
      };
    })
    .filter((g) => g.rows.length);
}

/* ────────────────────────── тексты (из PDF) ────────────────────────── */

const TEXTS = {
  priceDate: '04.09.2026',
  legal:
    'Прейскурант на услуги ООО «ФотоЛаб.ру» от 04.09.2026. Цены в рублях. Цены могут меняться без предварительного уведомления.',
  deadlines: 'Сроки исполнения могут изменяться в зависимости от загруженности лаборатории',
  storage: 'Хранение проявленных фотоплёнок — 30 календарных дней',
  c41Note:
    'Во избежание загрязнения автоматической проявочной машины мы проявляем киноплёнки с процессом C-41 отдельно от всех фотоплёнок, методом ручной проявки.',
};

const NOTES = {
  devScan: [
    'Без претензий принимаются плёнки с истёкшим сроком годности и в неоригинальных кассетах.',
    'Сканирование в TIFF 8 bit: +50% к стоимости услуги, TIFF 16 bit: +100% к стоимости услуги.',
    'Срочное сканирование: +50% к стоимости.',
    'Срочная проявка только для C-41: +50% к стоимости.',
    'Плёнки тип 220: +100% к стоимости.',
  ],
  extraDevScan: {
    title: 'Дополнительные услуги',
    items: [
      'Упаковка плёнки в принт-файл: +105 руб.',
      'Упаковка плёнки в рулонный сливер: +42 руб.',
      'PUSH/PULL: +105 руб. к стоимости услуги.',
    ],
  },
  dev: {
    extra: {
      title: 'Дополнительные услуги',
      items: [
        'PUSH/PULL: +105 руб. к стоимости услуги.',
        'Срочное выполнение только для C-41: +50% к стоимости.',
      ],
    },
    disclaimer:
      'Мы относимся к вашим фотоплёнкам с предельной аккуратностью, тем не менее, при наступлении форс-мажорных обстоятельств, приведших к порче вашей фотоплёнки, лаборатория компенсирует только стоимость катушки, такой же не отснятой фотоплёнки.',
  },
  scan: {
    equipment: 'Оборудование: сканер Noritsu HS-1800',
    notes: ['Срочность: +50%.', 'TIFF 8 bit: +50%, TIFF 16 bit: +100%.', 'Тип 220: +100%.'],
    important: {
      title: 'Важная информация',
      items: [
        'Минимальный отрезок плёнки тип 135: 3 кадра.',
        'Минимальный отрезок плёнки тип 120: 2 кадра.',
        'Если плёнка нарезана на отрезки меньшей длины — см. раздел «Сканирование плёнок по 1 кадру».',
      ],
    },
  },
};

/* ────────────────────────── вёрстка ────────────────────────── */

const notesList = (items, className = 'notes') =>
  `<ul class="${className}">${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;

function sectionHead(num, title, lead = '') {
  return `
      <header class="section-head">
        <span class="section-num" aria-hidden="true">${num}</span>
        <div>
          <h2 class="section-title">${esc(title)}</h2>
          ${lead ? `<p class="section-lead">${lead}</p>` : ''}
        </div>
      </header>`;
}

function priceTable({ head, rows, caption = '' }) {
  return `
      <div class="table-wrap">
        <table class="price-table">
          <thead>
            <tr>${head.map((h) => `<th${h.num ? ' class="num"' : ''} scope="col">${h.html ?? esc(h.text)}</th>`).join('')}</tr>
          </thead>
          <tbody>
${rows}
          </tbody>
        </table>
      </div>${caption ? `\n      <p class="table-caption">${caption}</p>` : ''}`;
}

const processCell = (g, span) =>
  `<th scope="rowgroup" rowspan="${span}" class="row-process"><span class="process-name">${esc(g.title)}</span><span class="process-time">${esc(g.time)}</span></th>`;

/** Строки таблицы: у первой строки группы — ячейка с rowspan, у остальных её нет. */
function groupRows(group, headCell, bodyCells) {
  return group.rows
    .map(
      (r, i) =>
        `              <tr>${i === 0 ? headCell(group) : ''}${bodyCells(r)}</tr>`,
    )
    .join('\n');
}

function renderDevScan(groups) {
  const body = groups
    .map((g) =>
      groupRows(
        g,
        (gr) => processCell(gr, gr.rows.length),
        (r) =>
          `<td class="fmt">${esc(r.formats)}</td><td class="num">${money(r.std)}</td><td class="num">${money(r.prem)}</td>`,
      ),
    )
    .join('\n');

  return priceTable({
    head: [
      { text: 'Процесс' },
      { text: 'Тип плёнки' },
      { num: true, html: 'Стандарт<span>20×30, JPG</span>' },
      { num: true, html: 'Премиум<span>40×60, JPG</span>' },
    ],
    rows: body,
    caption:
      'Цена за одну плёнку. Форматы 135 и 120 стоят одинаково, тип 220 — отдельная строка.',
  });
}

function renderDev(groups) {
  const body = groups
    .map((g) =>
      groupRows(
        g,
        (gr) => processCell(gr, gr.rows.length),
        (r) => `<td class="fmt">${esc(r.formats)}</td><td class="num">${money(r.price)}</td>`,
      ),
    )
    .join('\n');

  return priceTable({
    head: [{ text: 'Процесс' }, { text: 'Тип плёнки' }, { text: 'Стоимость, ₽', num: true }],
    rows: body,
  });
}

function renderScan(fileTypes) {
  const body = fileTypes
    .map((g) =>
      groupRows(
        g,
        (gr) =>
          `<th scope="rowgroup" rowspan="${gr.rows.length}" class="row-filetype">${esc(gr.fileType)}</th>`,
        (r) =>
          `<td class="fmt">${esc(r.formats)}</td><td class="num">${money(r.std)}</td><td class="num">${money(r.prem)}</td>`,
      ),
    )
    .join('\n');

  return priceTable({
    head: [
      { text: 'Формат файла' },
      { text: 'Тип плёнки' },
      { num: true, html: 'Стандарт<span>20×30</span>' },
      { num: true, html: 'Премиум<span>40×60</span>' },
    ],
    rows: body,
    caption:
      'Сканирование плёнки целиком (нерезанной). Стандарт — 2047×3090 px, Премиум — 4492×6774 px. Покадровое сканирование — отдельный раздел прайса.',
  });
}

/* ────────────────────────── сборка страницы ────────────────────────── */

const devScanGroups = buildDevScanTable();
const devGroups = buildDevTable();
const scanGroups = buildScanTable();

const sections = `
  <section class="price-section" id="dev-scan">
    ${sectionHead(
      '01',
      'Проявка + сканирование',
      'Комплексная услуга: плёнка проявляется и сразу оцифровывается на Noritsu HS-1800.',
    )}
    ${renderDevScan(devScanGroups)}
    <div class="notes-block">
      ${notesList(NOTES.devScan)}
      <p class="footnote"><span class="ref">*</span> ${esc(TEXTS.c41Note)}</p>
      <div class="extra">
        <h3 class="extra-title">${esc(NOTES.extraDevScan.title)}</h3>
        ${notesList(NOTES.extraDevScan.items, 'notes notes--tight')}
      </div>
    </div>
  </section>

  <section class="price-section" id="dev">
    ${sectionHead(
      '02',
      'Только проявка фотоплёнки',
      'Проявка без сканирования: форматы 135, 120, 220 и листовые 9×12 / 13×18 см.',
    )}
    ${renderDev(devGroups)}
    <div class="notes-block">
      <div class="extra">
        <h3 class="extra-title">${esc(NOTES.dev.extra.title)}</h3>
        ${notesList(NOTES.dev.extra.items, 'notes notes--tight')}
      </div>
      <p class="footnote">${esc(NOTES.dev.disclaimer)}</p>
      <p class="footnote"><span class="ref">*</span> ${esc(TEXTS.c41Note)}</p>
    </div>
  </section>

  <section class="price-section" id="scan">
    ${sectionHead('03', 'Только сканирование фотоплёнки', esc(NOTES.scan.equipment))}
    ${renderScan(scanGroups)}
    <div class="notes-block">
      ${notesList(NOTES.scan.notes)}
      <div class="extra">
        <h3 class="extra-title">${esc(NOTES.scan.important.title)}</h3>
        ${notesList(NOTES.scan.important.items, 'notes notes--tight')}
      </div>
    </div>
    <div class="callouts">
      <p class="callout callout--text">${esc(TEXTS.deadlines)}</p>
      <p class="callout callout--mark">${esc(TEXTS.storage)}</p>
    </div>
  </section>`;

const template = readFileSync(join(paths.src, 'index.html'), 'utf8');
const header = readFileSync(join(paths.src, 'partials/header.html'), 'utf8');
const footer = readFileSync(join(paths.src, 'partials/footer.html'), 'utf8');

const html = template
  .replace('<!--{{HEADER}}-->', header)
  .replace('<!--{{SECTIONS}}-->', sections)
  .replace('<!--{{FOOTER}}-->', footer)
  .replaceAll('{{PRICE_DATE}}', TEXTS.priceDate)
  .replaceAll('{{LEGAL}}', esc(TEXTS.legal))
  .replaceAll('{{BUILD_YEAR}}', String(new Date().getFullYear()));

rmSync(paths.dist, { recursive: true, force: true });
mkdirSync(paths.dist, { recursive: true });
writeFileSync(join(paths.dist, 'index.html'), html, 'utf8');
cpSync(join(paths.src, 'styles.css'), join(paths.dist, 'styles.css'));
cpSync(join(paths.src, 'app.js'), join(paths.dist, 'app.js'));
cpSync(join(paths.src, 'assets'), join(paths.dist, 'assets'), { recursive: true });
cpSync(join(paths.src, 'robots.txt'), join(paths.dist, 'robots.txt'));

const rows = (arr) => arr.reduce((n, g) => n + g.rows.length, 0);
console.log(
  `✓ dist/index.html — ${(html.length / 1024).toFixed(1)} KB · строк: ` +
    `проявка+сканирование ${rows(devScanGroups)}, проявка ${rows(devGroups)}, сканирование ${rows(scanGroups)}`,
);
