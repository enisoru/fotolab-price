import 'server-only';

import { storedProcedure } from '../db';
import { FilmPriceListView } from './FilmPriceListView';
import { buildFilmPriceData } from './price-data';
import './film-price.css';

export default async function FilmPriceList() {
  const [development, scan, developmentScan] = await Promise.all([
    storedProcedure('webapi.ProductFilmDevelopment'),
    storedProcedure('webapi.ProductFilmScan'),
    storedProcedure('webapi.ProductFilmDevelopmentScan'),
  ]);

  const data = buildFilmPriceData({ development, scan, developmentScan });
  return <FilmPriceListView data={data} />;
}
