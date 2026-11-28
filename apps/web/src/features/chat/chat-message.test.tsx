import { render, screen } from "@testing-library/react";
import { IntlProvider } from "use-intl";
import { expect, it } from "vitest";
import en from "@/i18n/en.json";
import { ChatMessageBody } from "./chat-message";

it("lets Arabic and French resolve their own bidi directions and escapes markup", () => {
  const attack = '<img src="x" onerror="alert(1)">';
  const { container } = render(
    <IntlProvider locale="en" messages={en} timeZone="UTC">
      <ChatMessageBody content={{ kind: "text", body: "مرحبا" }} />
      <ChatMessageBody content={{ kind: "text", body: "Bien joué" }} />
      <ChatMessageBody content={{ kind: "text", body: attack }} />
    </IntlProvider>,
  );
  expect(screen.getByText("مرحبا").getAttribute("dir")).toBe("auto");
  expect(screen.getByText("Bien joué").getAttribute("dir")).toBe("auto");
  expect(screen.getByText(attack).textContent).toBe(attack);
  expect(container.querySelector("img")).toBeNull();
});
