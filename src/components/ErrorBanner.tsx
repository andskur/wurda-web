export function ErrorBanner({
  code,
  message,
  devMessage,
  onRetry,
}: {
  code?: string;
  message: string;
  devMessage?: string | null;
  onRetry?: () => void;
}) {
  return (
    <div className="error-banner" role="alert">
      <div className="error-banner-body">
        {code && import.meta.env.DEV && <span className="error-code">{code}</span>}
        <span>{message}</span>
      </div>
      {import.meta.env.DEV && devMessage && <div className="error-dev">{devMessage}</div>}
      {onRetry && (
        <div className="error-actions">
          <button type="button" className="btn-primary error-retry-btn" onClick={onRetry}>
            Try again
          </button>
        </div>
      )}
    </div>
  );
}
