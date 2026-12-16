import { useQueryStates } from 'nuqs';
import { yearTopSearchParams } from '../searchParams';

export function useYearTopParams() {
  const [params, setParams] = useQueryStates(
    {
      ...yearTopSearchParams,
      // Keep ?year= in the URL even for the current year (the page redirects when it is missing)
      year: yearTopSearchParams.year.withOptions({ clearOnDefault: false }),
    },
    {
      shallow: false,
      history: 'replace', // Use replace to avoid cluttering browser history
      throttleMs: 500, // Debouncing for search inputs
    }
  );

  return { params, setParams };
}
