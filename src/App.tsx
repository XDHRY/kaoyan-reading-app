import { Routes, Route } from "react-router";
import { Layout } from "@/components/Layout";
import Home from "@/pages/Home";
import SopPage from "@/pages/SopPage";
import LibraryPage from "@/pages/LibraryPage";
import PracticePage from "@/pages/PracticePage";
import SettingsPage from "@/pages/SettingsPage";
import PromptsPage from "@/pages/PromptsPage";
import GeneratePage from "@/pages/GeneratePage";
import GuidePage from "@/pages/GuidePage";
import NotFound from "@/pages/NotFound";

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/sop" element={<SopPage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/practice/:id" element={<PracticePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/prompts" element={<PromptsPage />} />
        <Route path="/generate" element={<GeneratePage />} />
        <Route path="/guide" element={<GuidePage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Layout>
  );
}
