import { Routes, Route } from "react-router";
import { Layout } from "@/components/Layout";
import { UserProvider } from "@/hooks/useUser";
import { FontSizeProvider } from "@/hooks/useFontSize";
import { ProfileGate } from "@/components/ProfileGate";
import Home from "@/pages/Home";
import SopPage from "@/pages/SopPage";
import LibraryPage from "@/pages/LibraryPage";
import PracticePage from "@/pages/PracticePage";
import SettingsPage from "@/pages/SettingsPage";
import PromptsPage from "@/pages/PromptsPage";
import GeneratePage from "@/pages/GeneratePage";
import GuidePage from "@/pages/GuidePage";
import WrongBookPage from "@/pages/WrongBookPage";
import VocabPage from "@/pages/VocabPage";
import StatsPage from "@/pages/StatsPage";
import MePage from "@/pages/MePage";
import HistoryPage from "@/pages/HistoryPage";
import AdminPage from "@/pages/AdminPage";
import NotFound from "@/pages/NotFound";

export default function App() {
  return (
    <FontSizeProvider>
      <UserProvider>
        <ProfileGate />
        <Layout>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/sop" element={<SopPage />} />
            <Route path="/library" element={<LibraryPage />} />
            <Route path="/practice/:id" element={<PracticePage />} />
            <Route path="/wrong" element={<WrongBookPage />} />
            <Route path="/vocab" element={<VocabPage />} />
            <Route path="/stats" element={<StatsPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/prompts" element={<PromptsPage />} />
            <Route path="/generate" element={<GeneratePage />} />
            <Route path="/guide" element={<GuidePage />} />
            <Route path="/me" element={<MePage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Layout>
      </UserProvider>
    </FontSizeProvider>
  );
}
