import "../../styles/core/AiCreditBadge.scss";

function SparkleIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 2.5l1.8 5.2 5.2 1.8-5.2 1.8-1.8 5.2-1.8-5.2-5.2-1.8 5.2-1.8z" />
      <path d="M19.5 15.5l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9z" opacity="0.7" />
    </svg>
  );
}

// A small, always-on-screen credit pill — mounted once at the app root
// (see App.jsx) so it survives route changes and shows on both the
// signed-out (AuthLayout) and signed-in (AppLayout) shells alike.
// Fixed rather than embedded in either layout's own footer, since
// AppLayout has no footer at all and this should never depend on
// scroll position to be seen. Sits below modals/toasts (z-30) so it
// never blocks an actual interaction.
export default function AiCreditBadge() {
  return (
    <div className="pointer-events-none fixed bottom-3 right-3 z-30 sm:bottom-4 sm:right-4">
      <div className="ai-credit-badge pointer-events-auto flex items-center gap-1.5 rounded-full bg-slate-900/90 px-3 py-1.5 shadow-lg shadow-slate-900/20 ring-1 ring-white/10 backdrop-blur-sm">
        <SparkleIcon className="ai-credit-badge__sparkle h-3.5 w-3.5 shrink-0 text-violet-300" />
        <span className="text-[11px] font-medium text-white/60">Built using</span>
        <span className="ai-credit-badge__shimmer text-[11px] font-bold">
          Claude, Gemini, Sonnet &amp; Manus AI&apos;s
        </span>
      </div>
    </div>
  );
}
