import { cleanCatalogFilters, type CatalogParams } from '@/lib/catalog-filters';
import { getMovieCountryCodes, getMovieKeywords } from '@/lib/api/movies';
import { themeLabel } from '@/lib/movie-text-search/themes';

/**
 * Cleans the filters of a MAM or list URL, and names its themes. The long lists
 * are read only when the URL needs them. Pass `countries` when the page has them.
 */
export async function getCatalogFilters(
  params: CatalogParams,
  { directors, countries }: { directors: { name: string }[]; countries?: string[] }
) {
  const [countryCodes, keywords] = await Promise.all([
    countries ?? (params.country.length > 0 ? getMovieCountryCodes() : []),
    params.tema.length > 0 ? getMovieKeywords() : [],
  ]);
  const filters = cleanCatalogFilters(params, {
    countries: countryCodes,
    directors: directors.map((d) => d.name),
    keywords,
  });
  const themes = filters.themes.map((value) => ({ value, label: themeLabel(value) }));
  return { filters, themes };
}
