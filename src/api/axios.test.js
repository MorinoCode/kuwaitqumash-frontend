import { describe, it, expect, beforeEach } from "vitest";
import api, { apiBaseURL } from "./axios";
import useTenantStore from "../store/tenantStore";

beforeEach(() => {
  localStorage.clear();
  useTenantStore.setState({
    tenantId: null,
    subscriptionWarning: null,
  });
});

describe("api/axios interceptors", () => {
  it("exports a clean /api baseURL", () => {
    expect(apiBaseURL).toMatch(/\/api$/);
  });

  it("injects x-tenant-id from tenantStore and Bearer token from localStorage", () => {
    useTenantStore.setState({ tenantId: "  bloukat-silk  " });
    localStorage.setItem("token", "jwt-abc-123");

    const reqHandler = api.interceptors.request.handlers[0].fulfilled;
    const cfg = reqHandler({ headers: {} });
    expect(cfg.headers["x-tenant-id"]).toBe("bloukat-silk");
    expect(cfg.headers.Authorization).toBe("Bearer jwt-abc-123");

    // Explicit header takes precedence over store tenantId
    const explicitCfg = reqHandler({ headers: { "x-tenant-id": "override-slug" } });
    expect(explicitCfg.headers["x-tenant-id"]).toBe("override-slug");
  });

  it("tracks and clears subscription warning headers on responses", () => {
    const resFulfilled = api.interceptors.response.handlers[0].fulfilled;

    resFulfilled({
      headers: {
        "x-subscription-warning": "grace_period",
        "x-subscription-expires-at": "2026-12-31",
        "x-subscription-readonly": "true",
      },
    });
    expect(useTenantStore.getState().subscriptionWarning).toEqual(
      expect.objectContaining({
        type: "grace_period",
        expiresAt: "2026-12-31",
        isReadonly: true,
      }),
    );

    // Subsequent normal response clears warning
    resFulfilled({ headers: {} });
    expect(useTenantStore.getState().subscriptionWarning).toBeNull();
  });

  it("handles 403 SUBSCRIPTION_EXPIRED_READONLY and SUBSCRIPTION_INACTIVE errors", async () => {
    const resRejected = api.interceptors.response.handlers[0].rejected;

    await expect(
      resRejected({
        response: { status: 403, data: { code: "SUBSCRIPTION_EXPIRED_READONLY" } },
      }),
    ).rejects.toBeTruthy();
    expect(useTenantStore.getState().subscriptionWarning).toEqual({
      type: "expired_readonly",
      isReadonly: true,
    });

    await expect(
      resRejected({
        response: { status: 403, data: { code: "SUBSCRIPTION_INACTIVE" } },
      }),
    ).rejects.toBeTruthy();
    expect(useTenantStore.getState().subscriptionWarning).toEqual({
      type: "expired_readonly",
      isReadonly: true,
      inactive: true,
    });

    await expect(
      resRejected({ code: "ERR_NETWORK", message: "Network Error" }),
    ).rejects.toBeTruthy();
  });
});
