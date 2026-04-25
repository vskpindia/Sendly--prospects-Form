import { describe, expect, it } from "vitest";
import { diffWorkbookSnapshots } from "./helpers/sheet-diff";
import { createWorkbookSnapshot } from "./helpers/sheet-snapshot";
import { normalizeTraceEvent } from "./helpers/event-trace";

describe("0408 sheet observability helpers", () => {
  it("normalizes workbook snapshots into stable sheet, header, row, and scalar shapes", () => {
    const snapshot = createWorkbookSnapshot({
      Prospects: [
        ["Submission ID", "Status", 0, new Date("2026-04-09T10:00:00.000Z")],
        [
          "SUB-1",
          "Clean",
          true,
          new Date("2026-04-09T11:00:00.000Z"),
          "schema drift"
        ]
      ],
      Referrers: [[null, "Value"], ["R-1", "Mapped"]]
    });

    expect(snapshot).toEqual({
      sheets: {
        Prospects: {
          headerBackgrounds: [],
          headers: ["Submission ID", "Status", "Column 3", "Column 4", "Column 5"],
          protections: [],
          values: [
            ["Submission ID", "Status", 0, "2026-04-09T10:00:00.000Z"],
            [
              "SUB-1",
              "Clean",
              true,
              "2026-04-09T11:00:00.000Z",
              "schema drift"
            ]
          ],
          rows: [
            {
              "Submission ID": "SUB-1",
              Status: "Clean",
              "Column 3": true,
              "Column 4": "2026-04-09T11:00:00.000Z",
              "Column 5": "schema drift"
            }
          ]
        },
        Referrers: {
          headerBackgrounds: [],
          headers: ["Column 1", "Value"],
          protections: [],
          values: [[null, "Value"], ["R-1", "Mapped"]],
          rows: [
            {
              "Column 1": "R-1",
              Value: "Mapped"
            }
          ]
        }
      }
    });
  });

  it("reports added rows and cell-level changes by sheet name", () => {
    const before = createWorkbookSnapshot({
      Prospects: [
        ["Submission ID", "Status"],
        ["SUB-1", "Clean"]
      ]
    });
    const after = createWorkbookSnapshot({
      Prospects: [
        ["Submission ID", "Status"],
        ["SUB-1", "Clean"],
        ["SUB-2", "Throttled"]
      ]
    });

    const diff = diffWorkbookSnapshots(before, after);

    expect(diff.Prospects.addedRows).toHaveLength(1);
    expect(diff.Prospects.addedRows[0]).toEqual({
      "Submission ID": "SUB-2",
      Status: "Throttled"
    });
    expect(
      diffWorkbookSnapshots(
        createWorkbookSnapshot({
          Prospects: [["Submission ID", "Status"], ["SUB-1", "Clean"]]
        }),
        createWorkbookSnapshot({
          Prospects: [["Submission ID", "Status"], ["SUB-1", "Won"]]
        })
      ).Prospects.changedCells
    ).toEqual([
      {
        rowIndex: 2,
        column: "Status",
        before: "Clean",
        after: "Won"
      }
    ]);
  });

  it("normalizes trace events for spreadsheet writes and external side effects", () => {
    const mailEvent = normalizeTraceEvent({
      source: "MailApp",
      action: "sendEmail",
      at: new Date("2026-04-09T12:00:00.000Z"),
      detail: {
        recipient: "ava@example.com",
        options: {
          subject: "Welcome",
          htmlBody: "<p>Welcome</p>",
          attachments: [
            {
              name: "welcome.pdf",
              meta: {
                generatedAt: new Date("2026-04-09T11:30:00.000Z")
              }
            }
          ]
        }
      }
    });

    const driveEvent = normalizeTraceEvent({
      source: "DriveApp",
      action: "createFile",
      at: "2026-04-09T13:00:00.000Z",
      detail: {
        folderId: "folder-1",
        file: {
          name: "audit.json",
          bytes: 42,
          tags: ["audit", "sandbox"]
        }
      }
    });

    expect(mailEvent).toEqual({
      source: "MailApp",
      action: "sendEmail",
      at: "2026-04-09T12:00:00.000Z",
      detail: {
        recipient: "ava@example.com",
        options: {
          subject: "Welcome",
          htmlBody: "<p>Welcome</p>",
          attachments: [
            {
              name: "welcome.pdf",
              meta: {
                generatedAt: "2026-04-09T11:30:00.000Z"
              }
            }
          ]
        }
      }
    });
    expect(driveEvent).toEqual({
      source: "DriveApp",
      action: "createFile",
      at: "2026-04-09T13:00:00.000Z",
      detail: {
        folderId: "folder-1",
        file: {
          name: "audit.json",
          bytes: 42,
          tags: ["audit", "sandbox"]
        }
      }
    });
  });
});
