// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Vitest has no next.config, so `getImageProps` would use Next's default widths.
// This gives it the `images` widths of next.config.ts.
vi.mock('next/image', async () => {
  const { getImgProps } = await import('next/dist/shared/lib/get-img-props');
  const { imageConfigDefault, prepareImageConfig } = await import(
    'next/dist/shared/lib/image-config'
  );
  const { default: defaultLoader } = await import('next/dist/shared/lib/image-loader');
  return {
    getImageProps: (imgProps: Parameters<typeof getImgProps>[0]) =>
      getImgProps(imgProps, {
        defaultLoader,
        imgConf: prepareImageConfig({
          ...imageConfigDefault,
          deviceSizes: [640, 750, 828, 1080, 1200, 1920],
          imageSizes: [300, 400, 500, 600, 750, 1000],
        }),
      }),
  };
});

import { Avatar, AvatarFallback, AvatarImage } from './avatar';

const STORAGE_PHOTO =
  'https://klqkextpvzmukkmlceai.supabase.co/storage/v1/object/public/avatars/ana.jpg';
const OPTIMIZED_PHOTO = `/_next/image?url=${encodeURIComponent(STORAGE_PHOTO)}&w=300&q=75`;

/** Stands in for `window.Image`, which Radix uses to preload the photo. */
class FakeImage extends EventTarget {
  static requested: FakeImage[] = [];
  src = '';
  complete = false;
  naturalWidth = 0;
  crossOrigin: string | null = null;
  referrerPolicy = '';

  constructor() {
    super();
    FakeImage.requested.push(this);
  }
}

const requestedSrcs = () => FakeImage.requested.map((image) => image.src);

function settle(type: 'load' | 'error') {
  const image = FakeImage.requested.at(-1)!;
  act(() => {
    image.complete = true;
    image.naturalWidth = type === 'load' ? 1 : 0;
    image.dispatchEvent(new Event(type));
  });
}

function avatar(src?: string, onLoadingStatusChange?: (status: string) => void) {
  return (
    <Avatar>
      <AvatarImage src={src} alt="Ana" onLoadingStatusChange={onLoadingStatusChange} />
      <AvatarFallback>AN</AvatarFallback>
    </Avatar>
  );
}

const shownSrc = () => screen.getByRole('img').getAttribute('src');

describe('AvatarImage', () => {
  beforeEach(() => {
    FakeImage.requested = [];
    vi.stubGlobal('Image', FakeImage);
  });

  it('requests a storage photo once, at 300 px, through the optimizer', () => {
    render(avatar(STORAGE_PHOTO));
    settle('load');

    expect(requestedSrcs()).toEqual([OPTIMIZED_PHOTO]);
    expect(shownSrc()).toBe(OPTIMIZED_PHOTO);
    expect(screen.getByRole('img')).not.toHaveAttribute('srcset');
  });

  it.each([
    ['a Google photo', 'https://lh3.googleusercontent.com/a/abc=s96-c'],
    ['a blob preview', 'blob:http://localhost:3000/1234'],
    ['a data preview', 'data:image/png;base64,AAAA'],
    ['another Supabase project', 'https://other.supabase.co/storage/v1/a.jpg'],
  ])('leaves %s unchanged', (_, src) => {
    render(avatar(src));
    settle('load');

    expect(requestedSrcs()).toEqual([src]);
    expect(shownSrc()).toBe(src);
  });

  it('falls back to the original when the optimizer fails', () => {
    const onStatus = vi.fn();
    render(avatar(STORAGE_PHOTO, onStatus));
    settle('error');
    settle('load');

    expect(requestedSrcs()).toEqual([OPTIMIZED_PHOTO, STORAGE_PHOTO]);
    expect(shownSrc()).toBe(STORAGE_PHOTO);
    expect(onStatus).toHaveBeenCalledWith('error');
    expect(onStatus).toHaveBeenLastCalledWith('loaded');
  });

  it('shows the initials, without retrying again, when both fail', () => {
    render(avatar(STORAGE_PHOTO));
    settle('error');
    settle('error');

    expect(requestedSrcs()).toEqual([OPTIMIZED_PHOTO, STORAGE_PHOTO]);
    expect(screen.getByText('AN')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('tries the optimizer again for a new photo', () => {
    const other = STORAGE_PHOTO.replace('ana', 'beto');
    const { rerender } = render(avatar(STORAGE_PHOTO));
    settle('error');
    rerender(avatar(other));
    settle('load');

    expect(shownSrc()).toBe(OPTIMIZED_PHOTO.replace('ana', 'beto'));
  });
});
