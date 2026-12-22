import { BrowserRouter, Route, Routes } from "react-router-dom";

import { Layout } from "./components/Layout";
import { SavedProvider } from "./context/SavedContext";
import { TabsProvider } from "./context/TabsContext";
import { WurdaProvider } from "./context/WurdaContext";
import { AboutView } from "./views/AboutView";
import { EntryView } from "./views/EntryView";
import { InscriptionsView } from "./views/InscriptionsView";
import { InscriptionView } from "./views/InscriptionView";
import { NameView } from "./views/NameView";
import { RunesView } from "./views/RunesView";
import { SavedView } from "./views/SavedView";
import { SearchView } from "./views/SearchView";
import { VerseView } from "./views/VerseView";

function ComparePlaceholder() {
  return (
    <section className="card">
      <h1 className="section-heading">Compare words</h1>
      <p>Side-by-side word comparison opens in this tab.</p>
    </section>
  );
}

function DraftPlaceholder() {
  return (
    <section className="card">
      <h1 className="section-heading">Draft inscription</h1>
      <p>Your draft inscription builder opens in this tab.</p>
    </section>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <WurdaProvider>
        <SavedProvider>
          <TabsProvider>
            <Layout>
              <Routes>
                <Route path="/" element={<SearchView />} />
                <Route path="/entry" element={<EntryView />} />
                <Route path="/entry/*" element={<EntryView />} />
                <Route path="/inscriptions" element={<InscriptionsView />} />
                <Route path="/inscription/*" element={<InscriptionView />} />
                <Route path="/saved" element={<SavedView />} />
                <Route path="/compare" element={<ComparePlaceholder />} />
                <Route path="/draft" element={<DraftPlaceholder />} />
                <Route path="/name" element={<NameView />} />
                <Route path="/runes" element={<RunesView />} />
                <Route path="/verse" element={<VerseView />} />
                <Route path="/about" element={<AboutView />} />
              </Routes>
            </Layout>
          </TabsProvider>
        </SavedProvider>
      </WurdaProvider>
    </BrowserRouter>
  );
}
