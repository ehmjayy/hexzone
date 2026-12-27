interface BrandMarkProps {
  className?: string;
}

export function BrandMark({ className = "brand-mark" }: BrandMarkProps) {
  return (
    <svg className={className} viewBox="0 0 28 28" fill="none" aria-hidden="true">
      {/* Outer hexagonal globe silhouette */}
      <polygon
        points="14,3.5 23.1,8.75 23.1,19.25 14,24.5 4.9,19.25 4.9,8.75"
        fill="rgba(75, 156, 211, 0.14)"
        stroke="var(--brand-outer-stroke, rgba(108, 182, 232, 0.72))"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      {/* Top-left & bottom-right coastal-green facets */}
      <polygon points="14,3.5 14,14 4.9,8.75" fill="rgba(47, 184, 140, 0.28)" />
      <polygon points="14,24.5 23.1,19.25 14,14" fill="rgba(47, 184, 140, 0.34)" />
      {/* Upper-right ocean-blue facet */}
      <polygon points="14,3.5 23.1,8.75 14,14" fill="rgba(75, 156, 211, 0.36)" />
      {/* Inscribed primary triangle */}
      <polygon
        points="14,3.5 23.1,19.25 4.9,19.25"
        fill="rgba(47, 184, 140, 0.18)"
        stroke="var(--brand-accent-stroke, #58d6ad)"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      {/* Recursive inner subdivision triangle */}
      <polygon
        points="9.45,11.38 18.55,11.38 14,19.25"
        fill="rgba(75, 156, 211, 0.24)"
        stroke="var(--brand-inner-stroke, #f2f6f8)"
        strokeWidth="1.15"
        strokeLinejoin="round"
      />
    </svg>
  );
}
