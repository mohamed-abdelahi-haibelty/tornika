import type { ErrorCode } from "@tornika/protocol";
import { act, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { IntlProvider } from "use-intl";
import { Toaster } from "@/components/ui/sonner";
import en from "@/i18n/en.json";
import { useNotices } from "@/lib/notices-store";
import { HomeScreen } from "./home/home-screen";
import { useNavigator } from "./navigator";
import { SheetOutlet } from "./sheet-outlet";
import { usePresentError } from "./use-present-error";

const presenter: { current: (code: ErrorCode) => unknown } = { current: () => undefined };
function Capture() {
  const present = usePresentError();
  useEffect(() => {
    presenter.current = present;
  }, [present]);
  return null;
}
const present = (code: ErrorCode) => presenter.current(code);

function renderShell() {
  render(
    <IntlProvider locale="en" messages={en} timeZone="UTC">
      <Capture />
      <HomeScreen tab="play" />
      <SheetOutlet />
      <Toaster />
    </IntlProvider>,
  );
}

describe("presenting an expected error", () => {
  beforeEach(() => {
    useNotices.setState({ banner: null });
    useNavigator.getState().reset({ name: "home", tab: "play" });
  });

  it("shows a toast", async () => {
    renderShell();
    act(() => {
      present("RATE_LIMITED");
    });
    expect(await screen.findByText(en.errors.rateLimited)).toBeTruthy();
  });

  it("shows a banner on Home", () => {
    renderShell();
    act(() => {
      present("CAPACITY_FULL");
    });
    const banner = screen.getByRole("status");
    expect(banner.textContent).toContain(en.capacity.title);
    expect(banner.textContent).toContain(en.capacity.retry);
  });

  it("opens a sheet when the table is gone", () => {
    renderShell();
    act(() => {
      present("TABLE_NOT_FOUND");
    });
    expect(screen.getByRole("dialog", { name: en.errors.tableClosed })).toBeTruthy();
  });

  it("shows nothing for a stale action and returns field errors to the form", () => {
    renderShell();
    let result: unknown;
    act(() => {
      result = present("STALE");
    });
    expect(result).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => {
      result = present("USERNAME_TAKEN");
    });
    expect(result).toBe("account.usernameTaken");
  });
});
