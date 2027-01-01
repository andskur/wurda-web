import { useEffect } from "react";

export {
  DEFAULT_PAGE_TITLE,
  formatEntryPageTitle,
  formatInscriptionPageTitle,
  formatPageTitle,
} from "./pageTitle";

export function usePageTitle(title: string | null): void {
  useEffect(() => {
    if (title !== null) {
      document.title = title;
    }
  }, [title]);
}
