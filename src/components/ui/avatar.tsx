"use client"

import * as React from "react"
import * as AvatarPrimitive from "@radix-ui/react-avatar"
import { getImageProps } from "next/image"

import { cn } from "@/lib/utils"

function Avatar({
  className,
  ref,
  ...props
}: React.ComponentProps<typeof AvatarPrimitive.Root>) {
  return (
    <AvatarPrimitive.Root
      ref={ref}
      className={cn(
        "relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full",
        className
      )}
      {...props}
    />
  )
}

// Where uploaded avatars are stored. Must match the Supabase host in
// `images.remotePatterns` (next.config.ts): the optimizer rejects any other.
const STORAGE_ORIGIN = "https://klqkextpvzmukkmlceai.supabase.co/"

// 300 px covers the largest avatar (128 px at 2x). Only `src` is used: Radix
// preloads it, so a `srcSet` would download the photo twice.
function optimizedAvatarSrc(src: string) {
  return getImageProps({ src, alt: "", width: 150, height: 150 }).props.src
}

function AvatarImage({
  className,
  ref,
  src,
  onLoadingStatusChange,
  ...props
}: React.ComponentProps<typeof AvatarPrimitive.Image>) {
  // The optimizer fails with 402 once the monthly allowance is used up
  const [failedSrc, setFailedSrc] = React.useState<string>()
  const optimizable =
    typeof src === "string" &&
    src.startsWith(STORAGE_ORIGIN) &&
    src !== failedSrc
      ? src
      : undefined

  return (
    <AvatarPrimitive.Image
      ref={ref}
      className={cn("aspect-square h-full w-full object-cover", className)}
      src={optimizable ? optimizedAvatarSrc(optimizable) : src}
      onLoadingStatusChange={(status) => {
        if (status === "error" && optimizable) setFailedSrc(optimizable)
        onLoadingStatusChange?.(status)
      }}
      {...props}
    />
  )
}

function AvatarFallback({
  className,
  ref,
  ...props
}: React.ComponentProps<typeof AvatarPrimitive.Fallback>) {
  return (
    <AvatarPrimitive.Fallback
      ref={ref}
      className={cn(
        "flex h-full w-full items-center justify-center rounded-full bg-muted",
        className
      )}
      {...props}
    />
  )
}

export { Avatar, AvatarImage, AvatarFallback }
