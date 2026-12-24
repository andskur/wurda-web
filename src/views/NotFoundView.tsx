import { Link } from "react-router-dom";

import { formatPageTitle, usePageTitle } from "../lib/usePageTitle";

export function NotFoundView() {
  usePageTitle(formatPageTitle("Page not found"));
  return (
    <section className="card not-found-card" aria-label="Page not found">
      <h1 className="not-found-title">Page not found</h1>
      <p className="not-found-copy">
        That address does not match a page in Wurda. Try searching for a Proto-Germanic word or
        English meaning instead.
      </p>
      <Link to="/" className="btn-primary not-found-link">
        Go to search
      </Link>
    </section>
  );
}
