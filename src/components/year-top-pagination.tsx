'use client';

import { PaginationControls, type PaginationProps } from '@/components/pagination-controls';
import { useYearTopParams } from '@/lib/hooks/useYearTopParams';

export function YearTopPagination(props: PaginationProps) {
  const { setParams } = useYearTopParams();
  return <PaginationControls {...props} onPageChange={(page) => setParams({ page })} />;
}
