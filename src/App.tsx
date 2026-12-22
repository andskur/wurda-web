import { BrowserRouter, Route, Routes } from "react-router-dom";

import { Layout } from "./components/Layout";
import { DraftProvider } from "./context/DraftContext";
import { SavedProvider } from "./context/SavedContext";
import { TabsProvider } from "./context/TabsContext";
import { WurdaProvider } from "./context/WurdaContext";
import { AboutView } from "./views/AboutView";
import { CompareView } from "./views/CompareView";
import { DraftView } from "./views/DraftView";
import { EntryView } from "./views/EntryView";
import { InscriptionsView } from "./views/InscriptionsView";
import { InscriptionView } from "./views/InscriptionView";
import { MetreView } from "./views/MetreView";
import { NameView } from "./views/NameView";
import { RunesView } from "./views/RunesView";
import { SavedView } from "./views/SavedView";
import { SearchView } from "./views/SearchView";
import { VerseView } from "./views/VerseView";

export function App() {
  return (
    <BrowserRouter>
      <WurdaProvider>
        <SavedProvider>
          <DraftProvider>
            <TabsProvider>
              <Layout>
                <Routes>
                  <Route path="/" element={<SearchView />} />
                  <Route path="/entry" element={<EntryView />} />
                  <Route path="/entry/*" element={<EntryView />} />
                  <Route path="/inscriptions" element={<InscriptionsView />} />
                  <Route path="/inscription/*" element={<InscriptionView />} />
                  <Route path="/saved" element={<SavedView />} />
                  <Route path="/compare" element={<CompareView />} />
                  <Route path="/draft" element={<DraftView />} />
                  <Route path="/name" element={<NameView />} />
                  <Route path="/runes" element={<RunesView />} />
                  <Route path="/verse" element={<VerseView />} />
                  <Route path="/metre" element={<MetreView />} />
                  <Route path="/about" element={<AboutView />} />
                </Routes>
              </Layout>
            </TabsProvider>
          </DraftProvider>
        </SavedProvider>
      </WurdaProvider>
    </BrowserRouter>
  );
}
