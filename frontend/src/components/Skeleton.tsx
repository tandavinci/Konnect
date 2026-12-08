export function SkeletonBlock({ width = '100%', height = 16 }: { width?: number | string; height?: number | string }) {
  return <div className="skeleton" style={{ width, height }} aria-hidden="true" />;
}

export function SkeletonRows({ count = 4, label = 'Loading' }: { count?: number; label?: string }) {
  return (
    <div className="row-list" role="status" aria-live="polite" aria-label={label}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="row" style={{ display: 'grid', gap: '10px' }}>
          <SkeletonBlock width={`${45 + ((i * 13) % 30)}%`} height={18} />
          <SkeletonBlock width="70%" height={12} />
          <SkeletonBlock width="30%" height={12} />
        </div>
      ))}
    </div>
  );
}
