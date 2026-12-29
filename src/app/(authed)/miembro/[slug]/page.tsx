import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import { BreadcrumbLabel } from '@/components/breadcrumb-label';
import {
  DetailSkeleton,
  PageSkeleton,
} from '@/components/shared/page-skeletons';
import { getMemberProfile, resolveMemberParam } from '@/lib/api/member-profile';
import { getSeenProgress } from '@/lib/api/movie-seen';
import { getCurrentSession } from '@/lib/get-session';
import { MemberHeader } from './_components/member-header';
import { MemberSections } from './_components/member-sections';

export default function MemberPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <PageSkeleton className="container mx-auto max-w-6xl px-4 pb-10 pt-2">
          <DetailSkeleton
            header={{
              className: 'mb-6 pt-4 md:mb-8 md:pt-8',
              avatarClassName: 'size-16 sm:size-20',
              lines: ['h-9 sm:h-10', 'h-5'],
            }}
            panels={['h-48', 'h-64']}
          />
        </PageSkeleton>
      }
    >
      <MemberPageContent params={params} />
    </Suspense>
  );
}

async function MemberPageContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const session = await getCurrentSession();
  if (!session?.user) {
    redirect('/api/auth/clear-session');
  }

  const { slug: param } = await params;
  // Slugs and user ids are plain ASCII; anything else cannot match a member.
  if (!/^[A-Za-z0-9_-]+$/.test(param)) notFound();
  const resolution = await resolveMemberParam(param);
  if (resolution.kind === 'notFound') notFound();
  if (resolution.kind === 'redirect') {
    redirect(`/miembro/${resolution.slug}`);
  }

  const { member } = resolution;
  const isOwn = session.user.id === member.id;
  const [profile, seen] = await Promise.all([
    getMemberProfile(member.id),
    getSeenProgress(member.id),
  ]);

  return (
    <div className="min-h-svh bg-background text-foreground">
      <div className="container mx-auto max-w-6xl px-4 pb-10 pt-2">
        <BreadcrumbLabel label={member.name} />
        <MemberHeader
          member={member}
          isOwn={isOwn}
          user={isOwn ? session.user : null}
        />
        <MemberSections
          profile={profile}
          memberId={member.id}
          seen={seen}
          isOwn={isOwn}
          now={new Date()}
        />
      </div>
    </div>
  );
}
