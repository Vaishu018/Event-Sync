export default function Spinner({ size = 20 }) {
  return (
    <span
      className="inline-block animate-spin rounded-full"
      style={{
        width: size,
        height: size,
        background:
          'conic-gradient(from 0deg, #1e50dc, #2563eb, #38a8f5, #087da7, #6366f1, #1e50dc)',
        WebkitMask: 'radial-gradient(farthest-side, transparent calc(100% - 3px), #000 0)',
        mask: 'radial-gradient(farthest-side, transparent calc(100% - 3px), #000 0)',
      }}
      role="status"
      aria-label="Loading"
    />
  );
}
