"use client";

import Image, { type ImageProps } from "next/image";
import { useState } from "react";
import { cn } from "@/lib/utils";

type MediaProps = Omit<ImageProps, "fill" | "onLoad" | "onError"> & {
  /** Skeleton colour. Defaults to the surrounding text colour; set it when the frame differs from the section. */
  tone?: "light" | "dark";
};

/**
 * A `fill` image for a positioned frame. A skeleton holds the frame while the file loads, then the image
 * fades in over it. The fade sits on a wrapper, so the image's own transforms and transitions stay untouched.
 */
export function Media({ tone, className, style, alt, ...props }: MediaProps) {
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");

  return (
    <>
      <span
        aria-hidden
        className={cn(
          "media-skeleton pointer-events-none absolute inset-0 transition-opacity duration-500 motion-reduce:transition-none",
          tone === "dark" && "text-white",
          tone === "light" && "text-ink",
          state !== "loading" && "opacity-0",
        )}
      />
      <span
        className={cn(
          "absolute inset-0 transition-opacity duration-700 ease-out motion-reduce:transition-none",
          state === "loaded" ? "opacity-100" : "opacity-0",
        )}
      >
        <Image
          {...props}
          alt={alt}
          fill
          className={className}
          style={style}
          onLoad={() => setState("loaded")}
          onError={() => setState("error")}
        />
      </span>
    </>
  );
}
