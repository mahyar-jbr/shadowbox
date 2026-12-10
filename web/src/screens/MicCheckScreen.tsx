/**
 * The microphone check, on its own page between Before you start and the round. Sounds good, or
 * typing, goes straight into the round, and the check leaves the history so Back skips it.
 */
import { useParams } from "react-router";
import { MicCheck, useStartRound } from "../components/BeforeRound";

export function MicCheckScreen() {
  const { id = "" } = useParams();
  const startRound = useStartRound(id);
  return (
    <div className="mic-screen">
      <MicCheck back={{ label: "Back to your case", to: `/cases/${id}/practice` }} onDone={(mode) => startRound(mode, { replace: true })} />
    </div>
  );
}
