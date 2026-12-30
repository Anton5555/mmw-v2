import { useQueryStates } from 'nuqs';
import { listMoviesSearchParams } from '../searchParams';

export function useListMoviesParams() {
  const [params, setParams] = useQueryStates(listMoviesSearchParams, {
    shallow: false,
    history: 'replace', // Use replace to avoid cluttering browser history
    throttleMs: 500, // Debouncing for search inputs
  });

  return { params, setParams };
}
