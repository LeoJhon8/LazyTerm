import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// Keep named state utilities in the same groups as their numeric counterparts.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["ui", "welcome"] }],
      "ring-w": [{ ring: ["focus"] }],
      "outline-w": [{ outline: ["focus"] }],
      opacity: [{ opacity: ["disabled"] }],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
