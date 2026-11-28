import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IntlProvider } from "use-intl";
import { afterEach, expect, it, vi } from "vitest";
import { useFriends } from "@/features/friends/store";
import en from "@/i18n/en.json";
import { FriendRequests } from "./request-card";

afterEach(() => {
  useFriends.setState(useFriends.getInitialState());
  vi.unstubAllGlobals();
});

it("removes a request immediately and restores the same card when the action fails", async () => {
  let reply: (response: Response) => void = () => undefined;
  vi.stubGlobal(
    "fetch",
    vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          reply = resolve;
        }),
    ),
  );
  useFriends.setState({
    accountId: "me",
    list: {
      friends: [],
      outgoing: [],
      incoming: [
        {
          requestId: "64e44f77-8bcd-4510-bc14-35bc16521ad4",
          avatar: "theo",
          username: "Theo",
          userId: "theo",
        },
      ],
    },
  });
  render(
    <IntlProvider locale="en" messages={en} timeZone="UTC">
      <FriendRequests />
    </IntlProvider>,
  );
  const accept = () => screen.queryByRole("button", { name: "Accept" });
  const button = accept();
  if (button === null) throw new Error("missing friend request");
  fireEvent.click(button);
  expect(accept()).toBeNull();
  reply(Response.json({ ok: false, code: "CONFLICT" }, { status: 409 }));
  await waitFor(() => {
    expect(accept()).toBeInstanceOf(HTMLButtonElement);
  });
});
