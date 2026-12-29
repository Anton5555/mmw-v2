'use client';

import React, { createContext, use, useState } from 'react';
import { useRouter } from 'next/navigation';

// How long the slate stays up after the clap lands, before we navigate.
// Kept short: the slate is a flourish, it must not hold up navigation.
const HOLD_AFTER_CLAP_MS = 150;

type FilmSlateData = {
  id: number;
  scene: string;
  take: string;
  targetUrl: string;
};

type FilmSlateContextType = {
  isShowing: boolean;
  slateData: FilmSlateData | null;
  triggerSlate: (scene: string, targetUrl: string, take?: string) => void;
  onAnimationComplete: () => void;
  onExitComplete: () => void;
};

const FilmSlateContext = createContext<FilmSlateContextType | undefined>(
  undefined
);

export function FilmSlateProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isShowing, setIsShowing] = useState(false);
  const [slateData, setSlateData] = useState<FilmSlateData | null>(null);
  const router = useRouter();

  const triggerSlate = (
    scene: string,
    targetUrl: string,
    take: string = '01'
  ) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      router.push(targetUrl);
      return;
    }
    // Start fetching the route while the slate plays
    router.prefetch(targetUrl);
    setSlateData((previous) => ({
      // Same slate while it is up; a new one if the last is fading out.
      id: (previous?.id ?? 0) + (isShowing ? 0 : 1),
      scene,
      take,
      targetUrl,
    }));
    setIsShowing(true);
  };

  const onAnimationComplete = () => {
    setTimeout(() => {
      if (slateData?.targetUrl) {
        router.push(slateData.targetUrl);
      }
      // `slateData` stays until the fade out ends.
      setIsShowing(false);
    }, HOLD_AFTER_CLAP_MS);
  };

  const onExitComplete = () => setSlateData(null);

  return (
    <FilmSlateContext
      value={{
        isShowing,
        slateData,
        triggerSlate,
        onAnimationComplete,
        onExitComplete,
      }}
    >
      {children}
    </FilmSlateContext>
  );
}

export function useFilmSlate() {
  const context = use(FilmSlateContext);
  if (context === undefined) {
    throw new Error('useFilmSlate must be used within a FilmSlateProvider');
  }
  return context;
}
