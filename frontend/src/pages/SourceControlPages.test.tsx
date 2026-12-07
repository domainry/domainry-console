import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

import { ModelsPage } from "./SourceControlPages"

vi.mock("@/project-client", () => ({
  projectClient: {
    models: {
      list: vi.fn(async () => ({
        items: [{
          model_id: "model-1",
          key: "codex-current",
          display_name: "Codex Current (ChatGPT)",
          provider: "openai",
          provider_model: "current",
          protocol: "openai",
          context_window: 128000,
          max_output_tokens: 8192,
          input_micros_per_million: 0,
          output_micros_per_million: 0,
          capabilities: { tools: true, vision: false, reasoning: false },
          status: "active",
          version: 1,
          updated_at: "2030-01-02T03:04:05Z",
        }],
        total: 1,
      })),
      create: vi.fn(),
      update: vi.fn(),
      status: vi.fn(),
    },
    modelPolicies: {
      list: vi.fn(async () => ({
        items: [{
          policy_id: "policy-1",
          name: "Codex Local",
          scope: { organization_id: "company-1" },
          priority: 100,
          allowed_model_ids: ["model-1"],
          preferred_model_ids: ["model-1"],
          allowed_providers: ["openai"],
          allowed_protocols: ["openai"],
          maximum_input_micros_per_million: 0,
          maximum_output_micros_per_million: 0,
          status: "active",
          version: 1,
          updated_at: "2030-01-02T03:04:05Z",
        }],
        total: 1,
      })),
      create: vi.fn(),
      update: vi.fn(),
      status: vi.fn(),
    },
    budgets: {
      list: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      status: vi.fn(),
    },
  },
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("ModelsPage", () => {
  it("replaces catalog records before rendering policy columns", async () => {
    const user = userEvent.setup()
    render(<ModelsPage canWrite={false} />)

    expect(await screen.findByText("Codex Current (ChatGPT)")).toBeVisible()
    await user.click(screen.getByRole("button", { name: "模型白名单" }))

    expect(await screen.findByText("Codex Local")).toBeVisible()
    expect(screen.queryByText("Codex Current (ChatGPT)")).not.toBeInTheDocument()
  })
})
