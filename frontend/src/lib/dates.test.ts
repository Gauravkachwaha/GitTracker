import { describe, expect, it } from "vitest"

import {
  formatUtcDate,
  formatUtcDateTime,
  isDateInRange,
  previousRange,
  rangeFromPreset,
} from "@/lib/dates"
import { snapshotsInRange } from "@/lib/metrics"
import type { DailySnapshot } from "@/types/database"

describe("date-range filtering", () => {
  const now = new Date("2026-12-20T15:00:00.000Z")

  it("builds inclusive UTC presets", () => {
    expect(rangeFromPreset("7d", undefined, undefined, now)).toEqual({
      preset: "7d",
      start: "2026-12-14",
      end: "2026-12-20",
    })
    expect(rangeFromPreset("30d", undefined, undefined, now).start).toBe("2026-11-21")
    expect(rangeFromPreset("all")).toEqual({ preset: "all", start: null, end: null })
  })

  it("filters snapshot dates and timestamps to the selected UTC range", () => {
    const range = rangeFromPreset("custom", "2026-12-14", "2026-12-20")
    expect(isDateInRange("2026-12-14T23:00:00.000Z", range)).toBe(true)
    expect(isDateInRange("2026-12-13", range)).toBe(false)
    const snapshots = [
      { date: "2026-12-13" },
      { date: "2026-12-14" },
      { date: "2026-12-21" },
    ] as DailySnapshot[]
    expect(snapshotsInRange(snapshots, range).map((row) => row.date)).toEqual(["2026-12-14"])
  })

  it("builds a previous period of equal length", () => {
    expect(previousRange(rangeFromPreset("custom", "2026-12-14", "2026-12-20"))).toEqual({
      preset: "custom",
      start: "2026-12-07",
      end: "2026-12-13",
    })
    expect(previousRange(rangeFromPreset("all"))).toBeNull()
  })

  it("formats dates and times in IST as day/month/year", () => {
    expect(formatUtcDate("2026-12-26")).toBe("26/12/2026")
    expect(formatUtcDate("2026-12-26T18:39:14.241Z")).toBe("27/12/2026")
    expect(formatUtcDate(null)).toBe("—")
    expect(formatUtcDateTime("2026-12-20T10:00:00.000Z")).toBe("20/12/2026 15:30 IST")
    expect(formatUtcDateTime("2026-12-26T18:39:14.241Z")).toBe("27/12/2026 00:09 IST")
    expect(formatUtcDateTime(undefined)).toBe("—")
  })
})
