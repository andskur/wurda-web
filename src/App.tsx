import { BrowserRouter, Route, Routes } from "react-router-dom";

import { Layout } from "./components/Layout";
import { WurdaProvider } from "./context/WurdaContext";
import { EntryView } from "./views/EntryView";
import { RunesView } from "./views/RunesView";
import { SearchView } from "./views/SearchView";
import { VerseView } from "./views/VerseView";

function ViewPlaceholder({ title }: { title: string }) {
  return (
    <section className="card">
      <h1 className="section-heading">{title}</h1>
      <p>Ready for implementation.</p>
    </section>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <WurdaProvider>
        <Layout>
          <Routes>
            <Route path="/" element={<SearchView />} />
            <Route path="/entry" element={<EntryView />} />
            <Route path="/entry/*" element={<EntryView />} />
            <Route path="/runes" element={<RunesView />} />
            <Route path="/verse" element={<VerseView />} />
            <Route path="/about" element={<ViewPlaceholder title="About" />} />
          </Routes>
        </Layout>
      </WurdaProvider>
    </BrowserRouter>
  );
}
