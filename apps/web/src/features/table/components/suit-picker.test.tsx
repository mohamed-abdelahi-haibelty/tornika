import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SuitPicker } from "./suit-picker";

const NAMES = ["Carreau", "Trèfle", "Pique", "Cœur"] as const;

describe("SuitPicker", () => {
  it("R4.1 after a Valet: choosing a suit sends exactly that suit, and there is no Keep", () => {
    const onChoose = vi.fn();
    render(<SuitPicker title="Choose a suit" names={NAMES} onChoose={onChoose} />);
    expect(screen.getAllByRole("button")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Pique" }));
    expect(onChoose).toHaveBeenCalledWith(2);
  });

  it("R6.1 R6.2 after a same-rank play: Keep plays without naming a suit", () => {
    const onChoose = vi.fn();
    const onKeep = vi.fn();
    render(
      <SuitPicker
        title="Choose a suit"
        names={NAMES}
        onChoose={onChoose}
        keep={{ label: "Keep Cœur", onKeep }}
      />,
    );
    expect(screen.getAllByRole("button")).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "Keep Cœur" }));
    expect(onKeep).toHaveBeenCalledOnce();
    expect(onChoose).not.toHaveBeenCalled();
  });
});
