'use client';

import { PaginationControls, type PaginationProps } from '@/components/pagination-controls';
import { useMamMoviesParams } from '@/lib/hooks/useMamMoviesParams';

export function MamPagination(props: PaginationProps) {
  const { setParams } = useMamMoviesParams();
  return <PaginationControls {...props} onPageChange={(page) => setParams({ page })} />;
}
