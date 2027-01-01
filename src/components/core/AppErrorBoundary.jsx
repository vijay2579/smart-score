import { Component } from "react";
import { useLocation } from "react-router-dom";
import { isChunkLoadError, triggerGuardedChunkReload } from "../../utils/lazyWithRetry";

class InnerErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, recovering: false };
  }

  static getDerivedStateFromError(error) {
    if (isChunkLoadError(error)) {
      return { hasError: true, recovering: true };
    }
    return { hasError: true, recovering: false };
  }

  componentDidCatch(error) {
    if (isChunkLoadError(error)) {
      const reloaded = triggerGuardedChunkReload();
      if (!reloaded) {
        this.setState({ recovering: false });
      }
    }
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, recovering: false });
    }
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.state.recovering) {
      return (
        <div className="flex min-h-[50vh] flex-col items-center justify-center p-6 text-center text-slate-600">
          <p className="text-sm font-semibold text-slate-800">Refreshing latest version…</p>
          <p className="mt-1 text-xs text-slate-500">Loading updated study tools.</p>
        </div>
      );
    }

    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center p-6 text-center">
        <div className="max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Something didn&apos;t load properly</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            This usually happens after a fresh app update or a brief network drop. Tap below to reload the page cleanly.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Reload page
          </button>
        </div>
      </div>
    );
  }
}

export default function AppErrorBoundary({ children }) {
  const { pathname } = useLocation();
  return <InnerErrorBoundary resetKey={pathname}>{children}</InnerErrorBoundary>;
}
