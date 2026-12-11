/** Shown for any address the app doesn't know: a loose page from the binder, and the way back. */
import { ButtonLink } from "../components/Button";
import { AppBar, Masthead } from "../components/frame";
import { Brand } from "../components/Layout";
import { EmptyState } from "../components/notices";
import { usePageTitle } from "../components/newPage";

export function NotFound() {
  usePageTitle("This page isn't here");
  return (
    <div className="not-found">
      <Masthead bar={<AppBar brand={<Brand />} />} />
      <div className="page">
        <EmptyState
          art="/art/scenes/not-found.svg"
          title="This page isn't here"
          level={1}
          action={
            <ButtonLink size="lg" to="/" viewTransition>
              Go to the start
            </ButtonLink>
          }
        >
          <p>The link may be old, or the page isn't built yet.</p>
        </EmptyState>
      </div>
    </div>
  );
}
