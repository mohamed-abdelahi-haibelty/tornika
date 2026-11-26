import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SuitPicker } from "./suit-picker";

const NAMES = ["Carreau", "Trèfle", "Pique", "Cœur"] as const;

describe("SuitPicker", () => {
  it("R4.1 after a Valet: choosing a suit sends exactly that suit, and there is no Keep", () => {
    const onChoose = vi.fn();
    render(<SuitPicker title="Choose a suit" names={NAMES} keep={null} onChoose={onChoose} />);
    expect(screen.queryByRole("button", { name: /Keep/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pique" }));
    expect(onChoose).toHaveBeenCalledWith(2);
  });

  it("R6.2 an optional change: Keep sends no suit; a suit sends that suit", () => {
    const onChoose = vi.fn();
    render(
      <SuitPicker
        title="Changing suit is optional"
        names={NAMES}
        keep={{ label: "Keep Pique" }}
        onChoose={onChoose}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Keep Pique" }));
    expect(onChoose).toHaveBeenLastCalledWith(undefined);
    fireEvent.click(screen.getByRole("button", { name: "Cœur" }));
    expect(onChoose).toHaveBeenLastCalledWith(3);
  });

  it("Keep is the default: it has the focus when the picker opens", () => {
    render(
      <SuitPicker
        title="Changing suit is optional"
        names={NAMES}
        keep={{ label: "Keep Pique" }}
        onChoose={vi.fn()}
      />,
    );
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Keep Pique" }));
  });
});
