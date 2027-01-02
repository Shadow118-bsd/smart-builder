import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface ErrorBoundaryProps {
  children: ReactNode;
  scopeLabel?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error captured by boundary; UI falls back safely without exposing internals
  }

  handleReset = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="mx-auto my-10 max-w-lg rounded-2xl border border-border bg-card p-8 text-center"
        >
          <div className="mx-auto mb-3 inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--err-soft)] text-[var(--err)]">
            <AlertTriangle size={20} aria-hidden="true" />
          </div>
          <h2 className="m-0 text-[16px] font-semibold text-foreground">
            Không thể hiển thị {this.props.scopeLabel ?? 'khu vực này'}
          </h2>
          <p className="mt-1.5 mb-5 text-[13px] text-muted-foreground">
            Đã xảy ra sự cố hiển thị cục bộ. Bạn có thể tải lại khu vực này mà không làm mất dữ liệu đang mở.
          </p>
          <Button type="button" className="rounded-full" onClick={this.handleReset}>
            <RotateCcw size={14} />
            <span>Thử tải lại</span>
          </Button>
        </div>
      );
    }

    return this.props.children;
  }
}
