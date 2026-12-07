import { Route, Routes } from "react-router";
import { Layout } from "./components/Layout";
import { CaseScreen } from "./screens/CaseScreen";
import { Evidence } from "./screens/Evidence";
import { Landing } from "./screens/Landing";
import { NewCase } from "./screens/NewCase";
import { NotFound } from "./screens/NotFound";
import { Rehearsal } from "./screens/Rehearsal";
import { FreeLegalHelp } from "./screens/info/FreeLegalHelp";
import { HowItWorks } from "./screens/info/HowItWorks";
import { Privacy } from "./screens/info/Privacy";

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Landing />} />
        <Route path="cases/new" element={<NewCase />} />
        <Route path="cases/:id" element={<CaseScreen />} />
        <Route path="cases/:id/rehearse" element={<Rehearsal />} />
        <Route path="cases/:id/evidence" element={<Evidence />} />
        <Route path="how-it-works" element={<HowItWorks />} />
        <Route path="free-legal-help" element={<FreeLegalHelp />} />
        <Route path="privacy" element={<Privacy />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
