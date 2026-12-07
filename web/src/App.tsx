import { Route, Routes } from "react-router";
import { Layout } from "./components/Layout";
import { CaseScreen } from "./screens/CaseScreen";
import { Landing } from "./screens/Landing";
import { NotFound } from "./screens/NotFound";
import { Rehearsal } from "./screens/Rehearsal";

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Landing />} />
        <Route path="cases/:id" element={<CaseScreen />} />
        <Route path="cases/:id/rehearse" element={<Rehearsal />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
