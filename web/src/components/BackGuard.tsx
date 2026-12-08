/**
 * Catches the browser's back button, the back gesture and Android's Back during a round, so
 * they ask "Leave this round?" like the app bar's back does, instead of dropping the round.
 * It needs the app's data router; under a plain router (some tests) it does nothing.
 */
import { useContext, useEffect, useRef } from "react";
import { UNSAFE_DataRouterContext, useBlocker } from "react-router";

function Guard(props: { active: boolean; onBack: () => void }) {
  // Only moves through the browser's history: the round's own navigations always go through.
  const blocker = useBlocker(({ historyAction }) => props.active && historyAction === "POP");
  const onBack = useRef(props.onBack);
  useEffect(() => {
    onBack.current = props.onBack;
  });
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    blocker.reset();
    onBack.current();
  }, [blocker]);
  return null;
}

/** While `active`, a back move through the browser's history calls `onBack` and stays put. */
export function BackGuard(props: { active: boolean; onBack: () => void }) {
  const dataRouter = useContext(UNSAFE_DataRouterContext);
  return dataRouter ? <Guard {...props} /> : null;
}
