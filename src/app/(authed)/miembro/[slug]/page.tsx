import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import { BreadcrumbLabel } from '@/components/breadcrumb-label';
import { LoadingSpinner } from '@/components/shared/loading-spinner';
import { getMemberProfile, resolveMemberParam } from '@/lib/api/member-profile';
import { getCurrentSession } from '@/lib/get-session';
import { MemberHeader } from './_components/member-header';
import { MemberSections } from './_components/member-sections';

export default function MemberPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense fallback={<LoadingSpinner />}>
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
  const profile = await getMemberProfile(member.id);

  return (
    <div className="min-h-svh bg-background text-foreground">
      <div className="container mx-auto max-w-5xl px-4 pb-10 pt-6">
        <BreadcrumbLabel label={member.name} />
        <MemberHeader
          member={member}
          isOwn={isOwn}
          user={isOwn ? session.user : null}
        />
        <MemberSections profile={profile} isOwn={isOwn} now={new Date()} />
      </div>
    </div>
  );
}
