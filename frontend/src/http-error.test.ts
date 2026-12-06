import { describe, expect, it } from "vitest"

import { parseHTTPErrorResponse } from "./http-error"

describe("HTTP error response", () => {
  it("requires the canonical fields and ignores additive fields", () => {
    expect(parseHTTPErrorResponse({
      code: "project.record_changed",
      message: "Record changed",
      params: { revision: "7" },
      request_id: "request-7",
      future_field: { enabled: true },
    })).toEqual({
      code: "project.record_changed",
      message: "Record changed",
      params: { revision: "7" },
      request_id: "request-7",
    })
    expect(parseHTTPErrorResponse({ code: "legacy.error", detail: "old" })).toBeNull()
    expect(parseHTTPErrorResponse({
      code: "project.record_changed",
      message: "Record changed",
      params: { revision: 7 },
      request_id: "request-7",
    })).toBeNull()
  })
})
