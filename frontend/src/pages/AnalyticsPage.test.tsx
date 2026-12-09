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
        identity: { service_name: "praxis-console" },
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
  },
}))

beforeEach(() => {
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("Monitoring source-owner drill-down", () => {
  it("renders only Monitoring evidence and drills into the owner snapshot", async () => {
    const user = userEvent.setup()
    render(<AnalyticsPage />)

    const monitoringMetric = await screen.findByRole("button", { name: /Owner：1，查看 domainry-monitoring 证据/ })
    await user.click(monitoringMetric)
    expect(document.getElementById("monitoring-owners")?.scrollIntoView).toHaveBeenCalled()
    expect(screen.queryByText("模型用量与成本")).not.toBeInTheDocument()
  })
})
