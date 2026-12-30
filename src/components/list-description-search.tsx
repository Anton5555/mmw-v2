'use client';

import { DescriptionButton, useDescriptionSearch } from '@/components/description-search';
import { searchListAction } from '@/lib/actions/lists/search';
import { useListMoviesParams } from '@/lib/hooks/useListMoviesParams';

export function useListDescriptionSearch(listId: number) {
  const { params, setParams } = useListMoviesParams();
  return useDescriptionSearch({
    action: (text) => searchListAction(listId, text),
    params,
    setParams,
  });
}

export function ListDescriptionButton({
  listId,
  ...props
}: {
  listId: number;
  text: string;
  showPrivacyNote: boolean;
}) {
  return <DescriptionButton {...props} {...useListDescriptionSearch(listId)} />;
}
