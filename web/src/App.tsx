import { Route, Routes } from "react-router";
import { Layout } from "./components/Layout";
import { Landing } from "./screens/Landing";
import { NotFound } from "./screens/NotFound";

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Landing />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
