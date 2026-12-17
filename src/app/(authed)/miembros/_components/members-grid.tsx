'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import { memberHref } from '@/lib/users/member-href';

type Member = {
  id: string;
  name: string;
  slug: string | null;
  image: string | null;
};

/** Lowercase and strip accents so "jose" finds "José". */
function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

export function MembersGrid({ members }: { members: Member[] }) {
  const [query, setQuery] = useState('');
  const needle = normalize(query.trim());
  const visible = needle
    ? members.filter((member) => normalize(member.name).includes(needle))
    : members;

  return (
    <div className="space-y-6">
      <Input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Buscar miembro…"
        aria-label="Buscar miembro"
        className="max-w-sm"
      />
      {visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No hay miembros con ese nombre.
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {visible.map((member) => (
            <li key={member.id}>
              <Link
                href={memberHref(member)}
                className="flex h-full flex-col items-center gap-3 rounded-2xl border border-border bg-card p-4 text-center transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary"
              >
                <Avatar className="size-16">
                  <AvatarImage src={member.image ?? undefined} alt="" />
                  <AvatarFallback className="bg-secondary text-sm font-semibold">
                    {member.name.substring(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <span className="line-clamp-2 break-words text-sm font-medium">
                  {member.name}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
