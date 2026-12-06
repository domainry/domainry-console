import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { AnalyticsPage } from "./AnalyticsPage"

vi.mock("@/project-client", () => ({
  projectClient: {
    monitoring: {
      snapshot: vi.fn(async () => ({
        contract_version: "2",
        observed_at: "2030-01-02T03:04:05Z",
        runtime_id: "runtime-1",
        identity: { service_name: "domainry-console" },
        owners: [{
          descriptor: {
            contract_version: "2",
            schema_hash: "schema-1",
            owner: "domainry-code-control",
            module: "control",
            service: "code-control",
            topology: "saas",
            freshness_seconds: 60,
            capacity_keys: [],
            queue_keys: [],
            dependency_keys: [],
            slo_keys: [],
            control_keys: [],
          },
          observed_at: "2030-01-02T03:04:05Z",
          status: "healthy",
          capacities: [],
          queues: [],
          dependencies: [],
          slo_inputs: [],
          controls: [],
        }],
        collection_errors: [],
      })),
    },
    usageAnalytics: vi.fn(async () => ({
      period_start: "2030-01-01T00:00:00Z",
      period_end: "2030-02-01T00:00:00Z",
      as_of: "2030-01-02T03:04:05Z",
      totals: { event_count: 7, input_tokens: 100, output_tokens: 20, cost_micros: 1200, reserved_micros: 300 },
      forecast_cost_micros: 5000,
      anomalies: [],
      daily: [],
      allocations: [],
    })),
  },
}))

beforeEach(() => {
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("Analytics source-owner drill-down", () => {
  it("routes Usage metrics to the immutable ledger and Monitoring metrics to snapshot evidence", async () => {
    const navigate = vi.fn()
    const user = userEvent.setup()
    render(<AnalyticsPage onNavigate={navigate} />)

    const usageMetric = await screen.findByRole("button", { name: /模型调用：7，查看 domainry-usage 证据/ })
    await user.click(usageMetric)
    expect(navigate).toHaveBeenCalledWith("usage")

    const monitoringMetric = screen.getByRole("button", { name: /Owner：1，查看 domainry-monitoring 证据/ })
    await user.click(monitoringMetric)
    expect(document.getElementById("monitoring-owners")?.scrollIntoView).toHaveBeenCalled()
  })
})
