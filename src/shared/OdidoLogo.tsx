import { useId } from 'react';

/**
 * The ODIDO wordmark (O · D · I · D · O in the brand's soft gradients) as a
 * crisp, scalable SVG. The same shapes are used on the hardware form PDF.
 */
export function OdidoLogo({ height = 24, className, title = 'Odido' }: { height?: number; className?: string; title?: string }) {
  const id = useId().replace(/:/g, '');
  const g = (n: string) => `${id}-${n}`;
  const stops: [string, string, string][] = [
    ['o1', '#8fd8f5', '#b8ecd0'],
    ['d1', '#fbe9a0', '#f2c94c'],
    ['i1', '#f6d35b', '#f0a93c'],
    ['d2', '#f6a35a', '#f39a86'],
    ['o2', '#f4a6c8', '#b69cf4'],
  ];
  return (
    <svg viewBox="0 0 100 26" height={height} width={(height * 100) / 26} className={className} role="img" aria-label={title}>
      <title>{title}</title>
      <defs>
        {stops.map(([n, a, b]) => (
          <linearGradient key={n} id={g(n)} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={a} />
            <stop offset="1" stopColor={b} />
          </linearGradient>
        ))}
      </defs>
      <circle cx="13" cy="13" r="12" fill={`url(#${g('o1')})`} />
      <path d="M28 1 a12 12 0 0 1 0 24 z" fill={`url(#${g('d1')})`} />
      <rect x="43" y="1" width="7" height="24" fill={`url(#${g('i1')})`} />
      <path d="M66 1 a12 12 0 0 0 0 24 z" fill={`url(#${g('d2')})`} />
      <circle cx="81" cy="13" r="12" fill={`url(#${g('o2')})`} />
    </svg>
  );
}

