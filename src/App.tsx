import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";

import { Layout } from "./components/Layout";
import {
  AboutSkeleton,
  CompareSkeleton,
  InscriptionListSkeleton,
  LicencesSkeleton,
} from "./components/PageSkeleton";
import { DraftProvider } from "./context/DraftContext";
import { InscriptionsProvider } from "./context/InscriptionsContext";
import { LanguageProvider } from "./context/LanguageContext";
import { SavedProvider } from "./context/SavedContext";
import { TabsProvider } from "./context/TabsContext";
import { WurdaProvider } from "./context/WurdaContext";
import { DraftView } from "./views/DraftView";
import { EntryView } from "./views/EntryView";
import { InscriptionView } from "./views/InscriptionView";
import { MetreView } from "./views/MetreView";
import { NameView } from "./views/NameView";
import { NotFoundView } from "./views/NotFoundView";
import { RunesView } from "./views/RunesView";
import { SavedView } from "./views/SavedView";
import { SearchView } from "./views/SearchView";
import { VerseView } from "./views/VerseView";

const AboutView = lazy(() =>
  import("./views/AboutView").then((m) => ({ default: m.AboutView })),
);
const CompareView = lazy(() =>
  import("./views/CompareView").then((m) => ({ default: m.CompareView })),
);
const InscriptionsView = lazy(() =>
  import("./views/InscriptionsView").then((m) => ({ default: m.InscriptionsView })),
);
const LicencesView = lazy(() =>
  import("./views/LicencesView").then((m) => ({ default: m.LicencesView })),
);
const RuneView = lazy(() =>
  import("./views/RuneView").then((m) => ({ default: m.RuneView })),
);
const PoemsView = lazy(() =>
  import("./views/PoemsView").then((m) => ({ default: m.PoemsView })),
);
const PoemView = lazy(() =>
  import("./views/PoemView").then((m) => ({ default: m.PoemView })),
);

export function App() {
  return (
    <BrowserRouter>
      <WurdaProvider>
        <LanguageProvider>
          <InscriptionsProvider>
            <SavedProvider>
              <DraftProvider>
                <TabsProvider>
                  <Layout>
                  <Routes>
                    <Route path="/" element={<SearchView />} />
                    <Route path="/entry" element={<EntryView />} />
                    <Route path="/entry/*" element={<EntryView />} />
                    <Route
                      path="/inscriptions"
                      element={
                        <Suspense fallback={<InscriptionListSkeleton />}>
                          <InscriptionsView />
                        </Suspense>
                      }
                    />
                    <Route path="/inscription/*" element={<InscriptionView />} />
                    <Route path="/saved" element={<SavedView />} />
                    <Route
                      path="/compare"
                      element={
                        <Suspense fallback={<CompareSkeleton />}>
                          <CompareView />
                        </Suspense>
                      }
                    />
                    <Route path="/draft" element={<DraftView />} />
                    <Route path="/name" element={<NameView />} />
                    <Route path="/runes" element={<RunesView section="write" />} />
                    <Route path="/runes/read" element={<RunesView section="read" />} />
                    <Route path="/runes/alphabets" element={<RunesView section="alphabets" />} />
                    <Route
                      path="/rune/:scriptId/:runeSlug"
                      element={
                        <Suspense fallback={<AboutSkeleton />}>
                          <RuneView />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/poem"
                      element={
                        <Suspense fallback={<AboutSkeleton />}>
                          <PoemsView />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/poem/:poemId"
                      element={
                        <Suspense fallback={<AboutSkeleton />}>
                          <PoemView />
                        </Suspense>
                      }
                    />
                    <Route path="/verse" element={<VerseView />} />
                    <Route path="/metre" element={<MetreView />} />
                    <Route
                      path="/about"
                      element={
                        <Suspense fallback={<AboutSkeleton />}>
                          <AboutView />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/licences"
                      element={
                        <Suspense fallback={<LicencesSkeleton />}>
                          <LicencesView />
                        </Suspense>
                      }
                    />
                    <Route path="*" element={<NotFoundView />} />
                  </Routes>
                  </Layout>
                </TabsProvider>
              </DraftProvider>
            </SavedProvider>
          </InscriptionsProvider>
        </LanguageProvider>
      </WurdaProvider>
    </BrowserRouter>
  );
}
