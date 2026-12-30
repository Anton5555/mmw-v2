'use client';

import { DescriptionButton, useDescriptionSearch } from '@/components/description-search';
import { searchMamAction } from '@/lib/actions/mam/search';
import { useMamMoviesParams } from '@/lib/hooks/useMamMoviesParams';

export function useMamDescriptionSearch() {
  const { params, setParams } = useMamMoviesParams();
  return useDescriptionSearch({ action: searchMamAction, params, setParams });
}

export function MamDescriptionButton(props: { text: string; showPrivacyNote: boolean }) {
  return <DescriptionButton {...props} {...useMamDescriptionSearch()} />;
}
