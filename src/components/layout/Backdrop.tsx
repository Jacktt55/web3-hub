/**
 * Fixed, non-interactive editorial backdrop — a subtle technical grid,
 * two soft ambient corner glows (muted amber / slate-indigo), and a
 * faint SVG grain overlay. It sits at z-0 behind the app wrapper
 * (relative z-10) and has pointer-events disabled, so it can never
 * intercept clicks or cover content.
 */
export default function Backdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0">
      <div className="backdrop-grid absolute inset-0" />
      <div className="backdrop-glows absolute inset-0" />
      <div className="backdrop-grain absolute inset-0" />
    </div>
  );
}
