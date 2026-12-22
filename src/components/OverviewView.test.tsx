import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { model, summary } from "../../tests/wealthtrack-fixtures";
import { OverviewView } from "./OverviewView";

describe("finance overview", () => {
  it("marks a negative net cash flow distinctly and loads its charts", async () => {
    render(
      <OverviewView
        model={model}
        summary={{ ...summary, netCashFlowCents: -100, savingsRatePct: -2.5 }}
      />,
    );

    expect(screen.getByText("-$1.00")).toBeVisible();
    expect(document.querySelector(".change-pill")).toHaveClass("is-negative");
    await act(async () => {
      await import("./FinanceCharts");
    });
    expect(screen.getByRole("img", { name: /^Cash flow:/ })).toBeVisible();
    expect(
      screen.getByRole("img", { name: "Spending by category" }),
    ).toBeVisible();
  });
});
