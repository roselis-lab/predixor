import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { EditableTextField } from "../components/ui/EditableTextField";

describe("EditableTextField", () => {
  it("renders +placeholder affordance when empty", () => {
    render(
      <EditableTextField value={undefined} onCommit={() => {}} placeholder="Add note" ariaLabel="Add note" />
    );
    expect(screen.getByText(/Add note/)).toBeInTheDocument();
  });

  it("displays value when filled", () => {
    render(
      <EditableTextField value="hello" onCommit={() => {}} placeholder="Add note" ariaLabel="Add note" />
    );
    expect(screen.getByText("hello")).toBeInTheDocument();
  });

  it("commits trimmed value on blur", () => {
    const onCommit = vi.fn();
    render(
      <EditableTextField value={undefined} onCommit={onCommit} placeholder="Add note" ariaLabel="Add note" />
    );
    fireEvent.click(screen.getByText(/Add note/));
    const ta = screen.getByRole("textbox", { name: /Add note/i }) as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: "  new value  " } });
    fireEvent.blur(ta);
    expect(onCommit).toHaveBeenCalledWith("new value");
  });

  it("commits undefined when textarea blurs empty", () => {
    const onCommit = vi.fn();
    render(
      <EditableTextField value="prev" onCommit={onCommit} placeholder="Add note" ariaLabel="Add note" />
    );
    fireEvent.click(screen.getByText("prev"));
    const ta = screen.getByRole("textbox", { name: /Add note/i }) as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: "   " } });
    fireEvent.blur(ta);
    expect(onCommit).toHaveBeenCalledWith(undefined);
  });

  it("Escape cancels without calling onCommit", () => {
    const onCommit = vi.fn();
    render(
      <EditableTextField value="orig" onCommit={onCommit} placeholder="x" ariaLabel="x" />
    );
    fireEvent.click(screen.getByText("orig"));
    const ta = screen.getByRole("textbox") as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: "draft change" } });
    fireEvent.keyDown(ta, { key: "Escape" });
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByText("orig")).toBeInTheDocument();
  });

  it("applies bordered variant class when variant=bordered", () => {
    const { container } = render(
      <EditableTextField value="x" onCommit={() => {}} placeholder="p" ariaLabel="p" variant="bordered" />
    );
    expect(container.querySelector(".border-l-2")).toBeInTheDocument();
  });

  it("does not apply border in plain variant", () => {
    const { container } = render(
      <EditableTextField value="x" onCommit={() => {}} placeholder="p" ariaLabel="p" variant="plain" />
    );
    expect(container.querySelector(".border-l-2")).not.toBeInTheDocument();
  });

  it("contains no italic class in any state", () => {
    const { container, rerender } = render(
      <EditableTextField value="x" onCommit={() => {}} placeholder="p" ariaLabel="p" />
    );
    expect(container.querySelector(".italic")).not.toBeInTheDocument();
    rerender(<EditableTextField value={undefined} onCommit={() => {}} placeholder="p" ariaLabel="p" />);
    expect(container.querySelector(".italic")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText(/p/));
    expect(container.querySelector(".italic")).not.toBeInTheDocument();
  });
});
