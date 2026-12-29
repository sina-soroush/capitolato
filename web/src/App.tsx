import { Route, Routes } from 'react-router'
import Footer from './components/Footer'
import Header from './components/Header'
import { useLanguage } from './language'
import Alert from './pages/Alert'
import Ask from './pages/Ask'
import Quality from './pages/Quality'
import Tender from './pages/Tender'
import Tenders from './pages/Tenders'

export default function App() {
  const { t } = useLanguage()
  return (
    <div className="sheet">
      <a
        href="#content"
        className="fixed top-2 left-2 z-10 -translate-y-20 bg-pencil px-4 py-3 text-paper focus:translate-y-0"
      >
        {t.skip}
      </a>
      <Header />
      <main id="content">
        <Routes>
          <Route path="/tender/:id" element={<Tender />} />
          <Route path="/ask" element={<Ask />} />
          <Route path="/quality" element={<Quality />} />
          <Route path="/alert/:id" element={<Alert />} />
          <Route path="*" element={<Tenders />} />
        </Routes>
      </main>
      <Footer />
    </div>
  )
}
