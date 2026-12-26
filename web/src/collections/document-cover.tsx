import { useState } from "react"
import { BookOpenIcon } from "lucide-react"

export function DocumentCover({ src }: { src?: string | null }) {
  const [failedSource, setFailedSource] = useState<string>()
  const missing = !src || src === failedSource

  return (
    <div className="flex h-21 w-14 shrink-0 items-center justify-center overflow-hidden rounded-sm border">
      {missing ? (
        <BookOpenIcon
          role="img"
          aria-label="Couverture indisponible"
          className="size-4"
        />
      ) : (
        <img
          src={src}
          alt=""
          width="56"
          height="84"
          loading="lazy"
          className="h-full w-full object-cover"
          onError={() => setFailedSource(src)}
        />
      )}
    </div>
  )
}
