import { Link } from "react-router";

export function NotFound() {
  return (
    <div>
      <h1>This page isn't here</h1>
      <p>The link may be old, or the page isn't built yet.</p>
      <Link to="/">Go to the start</Link>
    </div>
  );
}
