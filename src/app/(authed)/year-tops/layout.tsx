import { SectionTransition } from '@/components/shared/section-transition';

// No data and no session here: every page calls `requireSession` itself.
export default function YearTopsLayout({ children }: { children: React.ReactNode }) {
  return <SectionTransition>{children}</SectionTransition>;
}
