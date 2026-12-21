import { BrowserRouter, Route, Routes } from "react-router-dom";

import { Layout } from "./components/Layout";
import { WurdaProvider } from "./context/WurdaContext";
import { AboutView } from "./views/AboutView";
import { EntryView } from "./views/EntryView";
import { InscriptionsView } from "./views/InscriptionsView";
import { InscriptionView } from "./views/InscriptionView";
import { NameView } from "./views/NameView";
import { RunesView } from "./views/RunesView";
import { SearchView } from "./views/SearchView";
import { VerseView } from "./views/VerseView";

export function App() {
  return (
    <BrowserRouter>
      <WurdaProvider>
        <Layout>
          <Routes>
            <Route path="/" element={<SearchView />} />
            <Route path="/entry" element={<EntryView />} />
            <Route path="/entry/*" element={<EntryView />} />
            <Route path="/inscriptions" element={<InscriptionsView />} />
            <Route path="/inscription/*" element={<InscriptionView />} />
            <Route path="/name" element={<NameView />} />
            <Route path="/runes" element={<RunesView />} />
            <Route path="/verse" element={<VerseView />} />
            <Route path="/about" element={<AboutView />} />
          </Routes>
        </Layout>
      </WurdaProvider>
    </BrowserRouter>
  );
}
