import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Reveal } from "../components/Reveal";
import { Swap } from "../components/Swap";
import {
  initFrost,
  resetFrostController,
  setFrostOpacity,
  setFrostPreset,
  setMotionTempo,
  useFrostConfig,
} from "./frost";

function Probe() {
  const cfg = useFrostConfig();
  return (
    <div>
      <span data-testid="opacity">{cfg.opacity}</span>
      <span data-testid="preset">{cfg.preset ?? "custom"}</span>
      <span data-testid="tempo">{cfg.tempo}</span>
    </div>
  );
}

describe("react/lib/frost global controller", () => {
  beforeEach(() => {
    resetFrostController();
    document.documentElement.className = "";
    localStorage.clear();
  });

  afterEach(() => {
    resetFrostController();
  });

  it("reacts to global opacity, preset, and tempo changes via useFrostConfig", () => {
    initFrost();
    const { rerender } = render(<Probe />);
    expect(screen.getByTestId("opacity").textContent).toBe("0.62");
    expect(screen.getByTestId("preset").textContent).toBe("balanced");

    setFrostPreset("tinted");
    rerender(<Probe />);
    expect(screen.getByTestId("opacity").textContent).toBe("0.85");
    expect(screen.getByTestId("preset").textContent).toBe("tinted");

    setFrostOpacity(0.48);
    setMotionTempo("quick");
    rerender(<Probe />);
    expect(screen.getByTestId("opacity").textContent).toBe("0.48");
    expect(screen.getByTestId("preset").textContent).toBe("custom");
    expect(screen.getByTestId("tempo").textContent).toBe("quick");
  });

  it("renders Swap and Reveal primitives with matching React semantics", () => {
    const { rerender } = render(
      <div>
        <Swap activeKey="a" data-testid="swap">A</Swap>
        <Reveal open={false} data-testid="reveal">Details</Reveal>
      </div>,
    );
    expect(screen.getByTestId("swap").getAttribute("data-swap-key")).toBe("a");
    expect(screen.getByTestId("reveal").getAttribute("data-state")).toBe("closed");

    rerender(
      <div>
        <Swap activeKey="b" data-testid="swap">B</Swap>
        <Reveal open data-testid="reveal">Details</Reveal>
      </div>,
    );
    expect(screen.getByTestId("swap").getAttribute("data-swap-key")).toBe("b");
    expect(screen.getByTestId("reveal").getAttribute("data-state")).toBe("open");
  });
});
