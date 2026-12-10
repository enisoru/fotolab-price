import type { ReactNode } from 'react';
import { FilmPriceFrame } from './FilmPriceFrame';
import { fileTypes, formatLabel, processes } from './price-data';
import type { FilmPriceData, ProcessPriceRow, ScanPriceRow } from './price-data';

const downloadUrl = 'https://fotolab.ru/api/price/download';
const pdfUrl = 'https://fotolab.ru/api/price/view';
const priceFormat = new Intl.NumberFormat('ru-RU');
const tiffTypes = fileTypes.slice(1);

type FileType = typeof fileTypes[number];

interface Heading {
  title: string;
  detail?: string;
  numeric?: boolean;
}

const scanHead: Heading[] = [
  { title: 'Стандарт', detail: '2047×3090 px', numeric: true },
  { title: 'Премиум', detail: '4492×6774 px', numeric: true },
];

function PriceTable({ label, headings, children }: { label: string; headings: Heading[]; children: ReactNode }) {
  return (
    <div className="table-wrap" data-price-table="">
      <table className="price-table">
        <caption className="visually-hidden">{label}</caption>
        <thead>
          <tr>
            {headings.map(({ title, detail, numeric }) => (
              <th key={title} scope="col" className={numeric ? 'num' : undefined}>
                {title}{detail && <span>{detail}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function PriceCells({ prices }: { prices: ProcessPriceRow['prices'] }) {
  return prices.map((price, column) => (
    <td key={column} className="num">{price === undefined ? '—' : priceFormat.format(price)}</td>
  ));
}

function RowLabel({ title, detail }: { title: string; detail?: string }) {
  return (
    <th scope="row">
      <span className="process-name">{title}</span>
      {detail && <span className="process-time">{detail}</span>}
    </th>
  );
}

function PackageTable({ file, rows }: { file: FileType; rows: ProcessPriceRow[] }) {
  return (
    <PriceTable label={`Проявка + сканирование, ${file}`} headings={[{ title: 'Процесс', detail: file }, ...scanHead]}>
      {rows.map(({ process, formats, prices }) => {
        const { title, time } = processes.get(process)!;
        return (
          <tr key={`${process}/${formats.join('/')}`}>
            <RowLabel title={title} detail={`${formatLabel(formats)} · ${time}`} />
            <PriceCells prices={prices} />
          </tr>
        );
      })}
    </PriceTable>
  );
}

function DevelopmentTable({ rows, pushPull = false }: { rows: ProcessPriceRow[]; pushPull?: boolean }) {
  const prices = pushPull ? ['PUSH, ₽', 'PULL, ₽'] : ['Стоимость, ₽'];
  const headings = [{ title: 'Процесс' }, { title: 'Тип плёнки' }, ...prices.map((title) => ({ title, numeric: true }))];
  return (
    <PriceTable label={pushPull ? 'Доплата за PUSH / PULL' : 'Только проявка фотоплёнки'} headings={headings}>
      {rows.map(({ process, formats, prices: values }) => {
        const { title, time } = processes.get(process)!;
        return (
          <tr key={`${process}/${formats.join('/')}`}>
            <RowLabel title={title} detail={pushPull ? undefined : time} />
            <td>{formatLabel(formats)}</td>
            <PriceCells prices={values} />
          </tr>
        );
      })}
    </PriceTable>
  );
}

function ScanningTable({ file, rows }: { file: FileType; rows: ScanPriceRow[] }) {
  return (
    <PriceTable label={`Только сканирование, ${file}`} headings={[{ title: 'Тип плёнки', detail: file }, ...scanHead]}>
      {rows.map(({ formats, prices, processIds }) => {
        const processNames = processIds.map((id) => processes.get(id)!.title).join(' / ');
        const details = [];
        if (file === 'JPG' && formats.every((format) => format === '135' || format === '120')) {
          details.push('Сканирование плёнки целиком (нерезанная), 1–3 часа');
        }
        if (processIds.length < processes.size) details.push(processNames);
        return (
          <tr key={`${formats.join('/')}/${processIds.join('/')}`} data-search-terms={processNames}>
            <RowLabel title={formatLabel(formats)} detail={details.join(' · ')} />
            <PriceCells prices={prices} />
          </tr>
        );
      })}
      {file === 'JPG' && (
        <tr>
          <RowLabel title="Покадровое сканирование" />
          <td colSpan={2}><a className="text-link" href={`${pdfUrl}#page=1`}>Цены в PDF</a></td>
        </tr>
      )}
    </PriceTable>
  );
}

function SectionHeading({ title, lead }: { title: string; lead?: string }) {
  return (
    <header className="section-head">
      <h2 className="section-title">{title}</h2>
      {lead && <p className="section-lead">{lead}</p>}
    </header>
  );
}

function C41Note() {
  return (
    <p className="footnote">
      * Во избежание загрязнения автоматической проявочной машины мы проявляем киноплёнки с процессом C-41 отдельно от всех фотоплёнок, методом ручной проявки.
    </p>
  );
}

function PreviewSearchStatus() {
  return (
    <>
      <p className="search-status" id="search-status" aria-live="polite" hidden>
        Показаны позиции по запросу «<span id="search-query" />».{' '}
        <button type="button" className="link-button" id="search-reset">Сбросить</button>
      </p>
      <p className="search-empty" id="search-empty" hidden>Услуги по этому запросу не найдены.</p>
    </>
  );
}

export function FilmPriceListView({ data, previewSearch = false }: { data: FilmPriceData; previewSearch?: boolean }) {
  const { packages, development, pushPull, scanning } = data;
  return (
    <FilmPriceFrame>
      <div className="price-layout">
        <header className="hero">
          <h1 className="hero-title">Прайс лист</h1>
        </header>

        <div className="price-sidebar">
          <a className="btn" href={downloadUrl}>Скачать прайс лист</a>
          <nav className="toc" aria-label="Разделы прайс-листа">
            <ul className="toc-list">
              <li><a href="#dev-scan">Проявка + сканирование</a></li>
              <li><a href="#dev">Только проявка</a></li>
              <li><a href="#scan">Только сканирование</a></li>
            </ul>
          </nav>
        </div>

        <div className="content">
          {previewSearch && <PreviewSearchStatus />}

          <section className="price-section" id="dev-scan">
            <SectionHeading title="Проявка + сканирование" />
            <PackageTable file="JPG" rows={packages.JPG} />
            <details className="price-details">
              <summary>Тарифы с TIFF 8 bit и TIFF 16 bit</summary>
              {tiffTypes.map((file) => <PackageTable key={file} file={file} rows={packages[file]} />)}
            </details>
            <div className="notes-block">
              <p className="section-lead">Без претензий принимаются плёнки с истёкшим сроком годности и в неоригинальных кассетах.</p>
              <ul className="notes">
                <li>Срочное сканирование: +50% к стоимости.</li>
                <li>Срочная проявка только для C-41: +50% к стоимости.</li>
              </ul>
              <C41Note />
              <h3 className="extra-title">Дополнительные услуги</h3>
              <ul className="notes">
                <li>Упаковка плёнки в принт-файл: +105 руб.</li>
                <li>Упаковка плёнки в рулонный сливер: +42 руб.</li>
                <li><a className="text-link" href="#push-pull">Доплата за PUSH / PULL</a></li>
              </ul>
            </div>
          </section>

          <section className="price-section" id="dev">
            <SectionHeading title="Только проявка фотоплёнки" />
            <DevelopmentTable rows={development} />
            <div className="notes-block">
              <h3 className="extra-title">Дополнительные услуги</h3>
              <details className="price-details" id="push-pull">
                <summary>Доплата за PUSH / PULL</summary>
                <DevelopmentTable rows={pushPull} pushPull />
              </details>
              <ul className="notes">
                <li>Срочное выполнение только для C-41: +50% к стоимости.</li>
              </ul>
              <p className="footnote">
                Мы относимся к вашим фотоплёнкам с предельной аккуратностью, тем не менее, при наступлении форс-мажорных обстоятельств, приведших к порче вашей фотоплёнки, лаборатория компенсирует только стоимость катушки такой же не отснятой фотоплёнки.
              </p>
              <C41Note />
            </div>
          </section>

          <section className="price-section" id="scan">
            <SectionHeading title="Только сканирование фотоплёнки" lead="Оборудование: сканер Noritsu HS-1800" />
            <ScanningTable file="JPG" rows={scanning.JPG} />
            <details className="price-details">
              <summary>Тарифы с TIFF 8 bit и TIFF 16 bit</summary>
              {tiffTypes.map((file) => <ScanningTable key={file} file={file} rows={scanning[file]} />)}
            </details>
            <div className="notes-block">
              <ul className="notes">
                <li>Срочность: +50%.</li>
              </ul>
              <h3 className="extra-title">Важная информация</h3>
              <ul className="notes">
                <li>Минимальный отрезок плёнки тип 135: 3 кадра.</li>
                <li>Минимальный отрезок плёнки тип 120: 2 кадра.</li>
              </ul>
              <p className="footnote">
                Если плёнка нарезана на отрезки меньшей длины, см. раздел{' '}
                <a className="text-link" href={`${pdfUrl}#page=2`}>«Сканирование плёнок по 1 кадру»</a>.
              </p>
            </div>
            <div className="callouts">
              <p className="callout callout--text">Сроки исполнения могут изменяться в зависимости от загруженности лаборатории</p>
              <p className="callout callout--mark">Хранение проявленных фотоплёнок — 30 календарных дней</p>
            </div>
          </section>

          <p className="legal">Цены в рублях. Цены могут меняться без предварительного уведомления.</p>
        </div>
      </div>
    </FilmPriceFrame>
  );
}
