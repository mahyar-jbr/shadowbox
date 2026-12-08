/** The app's routes: which screen shows at which address, and which ones need sign-in. */
import { Route, Routes } from "react-router";
import { RequireAuth } from "./auth/AuthContext";
import { Layout } from "./components/Layout";
import { CaseScreen } from "./screens/CaseScreen";
import { Evidence } from "./screens/Evidence";
import { Landing } from "./screens/Landing";
import { MyCases } from "./screens/MyCases";
import { NewCase } from "./screens/NewCase";
import { NotFound } from "./screens/NotFound";
import { OpenSample } from "./screens/OpenSample";
import { Pack } from "./screens/Pack";
import { Rehearsal } from "./screens/Rehearsal";
import { ScoreScreen } from "./screens/ScoreScreen";
import { SignIn } from "./screens/SignIn";
import { FreeLegalHelp } from "./screens/info/FreeLegalHelp";
import { HowItWorks } from "./screens/info/HowItWorks";
import { Privacy } from "./screens/info/Privacy";

export function App() {
  return (
    <Routes>
      <Route element={<Layout cover />}>
        <Route index element={<Landing />} />
        <Route
          path="cases"
          element={
            <RequireAuth>
              <MyCases />
            </RequireAuth>
          }
        />
        <Route
          path="cases/new"
          element={
            <RequireAuth>
              <NewCase />
            </RequireAuth>
          }
        />
      </Route>
      <Route element={<Layout />}>
        <Route path="sample" element={<OpenSample />} />
        <Route path="sign-in" element={<SignIn />} />
        <Route path="cases/:id" element={<CaseScreen />} />
        <Route path="cases/:id/rehearse" element={<Rehearsal />} />
        <Route path="cases/:id/rounds/:roundId" element={<ScoreScreen />} />
        <Route path="cases/:id/pack" element={<Pack />} />
        <Route
          path="cases/:id/evidence"
          element={
            <RequireAuth>
              <Evidence />
            </RequireAuth>
          }
        />
        <Route path="how-it-works" element={<HowItWorks />} />
        <Route path="free-legal-help" element={<FreeLegalHelp />} />
        <Route path="privacy" element={<Privacy />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
