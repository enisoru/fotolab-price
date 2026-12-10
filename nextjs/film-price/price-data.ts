// Порядок процессов, подписи и сроки опубликованы в PDF-прейскуранте.
export const processes = new Map([
  [1, { title: 'C-41, цветные негативы', time: '1–3 часа' }],
  [3, { title: 'ECN-2, цветная киноплёнка', time: '1 сутки' }],
  [4, { title: 'C-41*, киноплёнка', time: '1 сутки' }],
  [2, { title: 'D-76, ЧБ негативы', time: '1 сутки' }],
]);

const filmFormats = new Map([
  ['135', '135'], ['120', '120'], ['220', '220'],
  ['9x12', '9×12 см (4×5″)'], ['13x18', '13×18 см (5×7″)'],
]);

export const fileTypes = ['JPG', 'TIFF 8 bit', 'TIFF 16 bit'] as const;
const scanSizes = ['20x30', '40x60'] as const;
const developmentColumns = ['standard', 'push', 'pull'] as const;

type FileType = typeof fileTypes[number];
type ScanColumn = typeof scanSizes[number];
type DevelopmentColumn = typeof developmentColumns[number];
type Column = ScanColumn | DevelopmentColumn;
type JsonObject = Record<string, unknown>;

interface Product {
  process: number;
  format: string;
  price: number;
}

interface Tariff extends Product {
  column: Column;
}

interface ScanOption {
  file: FileType;
  column: ScanColumn;
}

export interface PriceRow {
  process: number;
  format: string;
  prices: (number | undefined)[];
}

export type ProcessPriceRow = PriceRow & { formats: string[] };
export type ScanPriceRow = ProcessPriceRow & { processIds: number[] };

export interface FilmPriceData {
  packages: Record<FileType, ProcessPriceRow[]>;
  development: ProcessPriceRow[];
  pushPull: ProcessPriceRow[];
  scanning: Record<FileType, ScanPriceRow[]>;
}

export interface FilmCatalog {
  development: unknown;
  scan: unknown;
  developmentScan: unknown;
}

function object(value: unknown): JsonObject {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Ожидался объект');
  }
  return value as JsonObject;
}

function id(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new Error('Ожидался числовой идентификатор');
  }
  return value;
}

function product(row: JsonObject): Product {
  const process = id(object(row.FilmType).FilmTypeId);
  const format = object(row.FilmFormat).Title;
  const rawPrice = object(row.Pricing).Price;
  const price = typeof rawPrice === 'string' && rawPrice.trim() ? Number(rawPrice) : rawPrice;
  if (!processes.has(process) || typeof format !== 'string' || !filmFormats.has(format)) {
    throw new Error(`Неизвестный формат или процесс: ${String(format)}, ${process}`);
  }
  if (typeof price !== 'number' || !Number.isFinite(price) || price < 0) {
    throw new Error('У тарифа нет корректной цены');
  }
  return { process, format, price };
}

function readRows<T>(name: string, value: unknown, mapRow: (row: JsonObject) => T): T[] {
  let rows: unknown;
  try {
    rows = typeof value === 'string' ? JSON.parse(value.replace(/^\uFEFF/, '')) : value;
  } catch (cause) {
    throw new Error(`${name}: не удалось разобрать JSON`, { cause });
  }
  if (!Array.isArray(rows)) throw new Error(`${name}: ожидался JSON-массив`);
  return rows.map((row, index) => {
    try {
      return mapRow(object(row));
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      throw new Error(`${name}, строка ${index + 1}: ${message}`, { cause });
    }
  });
}

function scanOption(row: JsonObject): ScanOption {
  const quality = object(row.FilmScanQuality);
  const file = fileTypes[id(quality.FilmScanQualityId) - 1];
  const title = quality.Title;
  const size = typeof title === 'string' ? title.match(/^(20x30|40x60)\b/i)?.[0].toLowerCase() : undefined;
  if (!file || (size !== '20x30' && size !== '40x60')) {
    throw new Error(`Неизвестный вариант сканирования: ${String(title)}`);
  }
  return { file, column: size };
}

function scanKey({ process, format }: Product, formatId: number) {
  return `${process}/${format}/${formatId}`;
}

function groupBy<T>(entries: T[], keyOf: (entry: T) => string) {
  const groups = new Map<string, T[]>();
  for (const entry of entries) {
    const key = keyOf(entry);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(entry);
  }
  return [...groups.values()];
}

// Сохраняет тариф, даже если доступен только один вариант сканирования.
function priceRows(entries: Tariff[], columns: readonly Column[]): PriceRow[] {
  return groupBy(entries, ({ process, format }) => `${process}/${format}`).map((group) => {
    const { process, format } = group[0];
    const prices = new Map<Column, number>();
    for (const { column, price } of group) {
      if (prices.has(column) && prices.get(column) !== price) {
        throw new Error(`Несколько цен для одного тарифа: ${process}/${format}/${column}`);
      }
      prices.set(column, price);
    }
    return { process, format, prices: columns.map((column) => prices.get(column)) };
  });
}

function mergeFormats<T extends PriceRow>(rows: T[], groupKey: (row: T) => number | number[]) {
  return groupBy(rows, (row) => JSON.stringify([groupKey(row), row.prices])).map((group) => ({
    ...group[0],
    formats: [...filmFormats.keys()].filter((format) => group.some((row) => row.format === format)),
  }));
}

export function formatLabel(formats: string[]) {
  const roll = formats.filter((format) => ['135', '120', '220'].includes(format)).join(' / ');
  const sheet = formats.filter((format) => !['135', '120', '220'].includes(format)).map((format) => filmFormats.get(format));
  return [roll, ...sheet].filter(Boolean).join(', ');
}

function processRows(entries: Tariff[], columns: readonly Column[]) {
  const rows = priceRows(entries, columns);
  return [...processes.keys()].flatMap((process) =>
    mergeFormats(rows.filter((row) => row.process === process), () => process),
  );
}

function scanRows(entries: Tariff[]) {
  const rows = priceRows(entries, scanSizes);
  const byFilm = [...filmFormats.keys()].flatMap((format) => {
    const formatRows = rows.filter((row) => row.format === format);
    return groupBy(formatRows, (row) => JSON.stringify(row.prices)).map((group) => ({
      ...group[0],
      processIds: [...processes.keys()].filter((process) => group.some((row) => row.process === process)),
    }));
  });
  return mergeFormats(byFilm, (row) => row.processIds);
}

function byFile<T>(getRows: (file: FileType) => T): Record<FileType, T> {
  return {
    JPG: getRows('JPG'),
    'TIFF 8 bit': getRows('TIFF 8 bit'),
    'TIFF 16 bit': getRows('TIFF 16 bit'),
  };
}

export function buildFilmPriceData(catalog: FilmCatalog): FilmPriceData {
  const development = readRows('ProductFilmDevelopment', catalog.development, (row) => {
    const column = developmentColumns[id(row.ProcessId) - 1];
    if (!column) throw new Error(`Неизвестный вариант проявки: ${String(row.ProcessId)}`);
    return { ...product(row), column };
  });
  const scanOptions = new Map<string, ScanOption>();
  const scanning = readRows('ProductFilmScan', catalog.scan, (row) => {
    const entry = product(row);
    const option = scanOption(row);
    const key = scanKey(entry, id(row.FormatId));
    const previous = scanOptions.get(key);
    if (previous && (previous.file !== option.file || previous.column !== option.column)) {
      throw new Error(`У одного формата сканирования разные параметры: ${key}`);
    }
    scanOptions.set(key, option);
    return { ...entry, ...option };
  });
  const packages = readRows('ProductFilmDevelopmentScan', catalog.developmentScan, (row) => {
    const entry = product(row);
    const key = scanKey(entry, id(row.ScanFormatId));
    const option = scanOptions.get(key);
    if (!option) throw new Error(`Формат сканирования для комплекта не найден: ${key}`);
    return { ...entry, ...option };
  });

  return {
    packages: byFile((file) => processRows(packages.filter((row) => row.file === file), scanSizes)),
    development: processRows(development.filter((row) => row.column === 'standard'), ['standard']),
    pushPull: processRows(development.filter((row) => row.column !== 'standard'), ['push', 'pull']),
    scanning: byFile((file) => scanRows(scanning.filter((row) => row.file === file))),
  };
}
