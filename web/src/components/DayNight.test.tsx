/** Tests for the Day or night switch: hidden where Night is off; a radio group that remembers the choice. */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { chooseTheme } from "../lib/theme";
import { DayNight } from "./DayNight";
import { Footer } from "./frame";

const html = document.documentElement;
const radio = (name: string) => screen.getByRole("radio", { name });

beforeEach(() => {
  localStorage.clear();
  html.removeAttribute("data-theme");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

it("isn't there where the build doesn't allow Night", () => {
  render(
    <MemoryRouter>
      <Footer />
    </MemoryRouter>,
  );
  expect(screen.queryByRole("radiogroup")).toBeNull();
  expect(html.hasAttribute("data-theme")).toBe(false);
});

describe("with Night allowed", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_NIGHT_THEME", "1");
    chooseTheme("device");
  });

  it("is a radio group of three in the footer, on Same as device until someone picks", async () => {
    const { container } = render(
      <MemoryRouter>
        <Footer />
      </MemoryRouter>,
    );
    const group = screen.getByRole("radiogroup", { name: "Day or night" });
    expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual(["Day", "Night", "Same as device"]);
    expect(radio("Same as device").getAttribute("aria-checked")).toBe("true");
    // One stop on the tab path: the chosen one
    expect([...group.querySelectorAll("[tabindex='0']")]).toEqual([radio("Same as device")]);
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } }, resultTypes: ["violations"] });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });

  it("changes the page at once and remembers it, and Same as device forgets it", async () => {
    render(<DayNight />);
    await userEvent.click(radio("Night"));
    expect(html.getAttribute("data-theme")).toBe("dark");
    expect(localStorage.getItem("sb-theme")).toBe("night");
    expect(radio("Night").getAttribute("aria-checked")).toBe("true");
    await userEvent.click(radio("Day"));
    expect(html.getAttribute("data-theme")).toBe("light");
    expect(localStorage.getItem("sb-theme")).toBe("day");
    await userEvent.click(radio("Same as device"));
    expect(localStorage.getItem("sb-theme")).toBeNull();
    // jsdom's "device" has no dark mode, so Same as device is Day here
    expect(html.getAttribute("data-theme")).toBe("light");
  });

  it("stays out of the landing's build-time HTML, where nobody without JavaScript could use it", () => {
    expect(renderToString(<DayNight />)).toBe("");
  });

  it("moves the choice with the arrow keys, Home and End, as a radio group does", async () => {
    render(<DayNight />);
    radio("Same as device").focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(radio("Day").getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(radio("Day"));
    await userEvent.keyboard("{ArrowDown}");
    expect(radio("Night").getAttribute("aria-checked")).toBe("true");
    expect(html.getAttribute("data-theme")).toBe("dark");
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(radio("Same as device").getAttribute("aria-checked")).toBe("true");
    await userEvent.keyboard("{Home}");
    expect(document.activeElement).toBe(radio("Day"));
    await userEvent.keyboard("{End}");
    expect(document.activeElement).toBe(radio("Same as device"));
    expect(localStorage.getItem("sb-theme")).toBeNull();
  });
});
