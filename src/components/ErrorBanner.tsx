export function ErrorBanner({ code, message }: { code: string; message: string }) {
  return (
    <div className="error-banner" role="alert">
      <span className="error-code">{code}</span>
      <span>{message}</span>
    </div>
  );
}
