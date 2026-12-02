import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useState } from "react";
import { computeLineTotal, useSalesPayments } from "./useSalesPayments";

vi.mock("../../api/axios", () => ({
  default: { post: vi.fn() },
}));

vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("computeLineTotal & useSalesPayments", () => {
  it("computes line totals with meters, qty, price, and discount clamped at 0", () => {
    expect(
      computeLineTotal({ meters: 4.5, price_per_meter: 10, cartQty: 2, discount: 5 }),
    ).toBe(85);
    expect(
      computeLineTotal({ meters: 1, price_per_meter: 5, quantity: 1, discount: 100 }),
    ).toBe(0);
  });

  it("auto-initializes first payment to grandTotal and supports split payments", () => {
    const initialCart = [{ id: 1, total_price: 100 }];
    const { result, rerender } = renderHook(
      ({ cart }) => {
        const [payments, setPayments] = useState([
          { method: "K-Net", amount: "", reference: "" },
        ]);
        const salesPayments = useSalesPayments({ cart, payments, setPayments });
        return { payments, ...salesPayments };
      },
      { initialProps: { cart: initialCart } },
    );

    expect(result.current.grandTotal).toBe(100);
    expect(result.current.payments[0].amount).toBe("100.000");
    expect(result.current.remaining).toBe(0);

    // Reduce first payment to 40 -> add second payment auto-fills remaining 60
    act(() => {
      result.current.updatePayment(0, "amount", "40");
    });
    expect(result.current.remaining).toBe(60);

    act(() => {
      result.current.addPaymentMethod();
    });
    expect(result.current.payments).toHaveLength(2);
    expect(result.current.payments[1].amount).toBe("60.000");

    // Shrink cart to 50 -> trims excess across split payments automatically
    rerender({ cart: [{ id: 1, total_price: 50 }] });
    expect(result.current.grandTotal).toBe(50);
    expect(result.current.totalPaid).toBe(50);

    // Clear cart -> resets payments back to single empty payment
    rerender({ cart: [] });
    expect(result.current.payments).toHaveLength(1);
    expect(result.current.payments[0].amount).toBe("");
  });
});
