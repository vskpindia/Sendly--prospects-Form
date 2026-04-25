import type { SnapshotScalar, WorkbookSnapshot } from "./sheet-snapshot";

export interface ChangedCell {
  rowIndex: number;
  column: string;
  before: SnapshotScalar;
  after: SnapshotScalar;
}

export interface SheetDiff {
  addedRows: Record<string, SnapshotScalar>[];
  changedCells: ChangedCell[];
}

export type WorkbookDiff = Record<string, SheetDiff>;

export function diffWorkbookSnapshots(
  before: WorkbookSnapshot,
  after: WorkbookSnapshot
): WorkbookDiff {
  const sheetNames = new Set([
    ...Object.keys(before.sheets),
    ...Object.keys(after.sheets)
  ]);

  return Object.fromEntries(
    Array.from(sheetNames).map((sheetName) => {
      const beforeSheet = before.sheets[sheetName];
      const afterSheet = after.sheets[sheetName];
      const headers = afterSheet?.headers ?? beforeSheet?.headers ?? [];
      const beforeRows = beforeSheet?.rows ?? [];
      const afterRows = afterSheet?.rows ?? [];
      const sharedRowCount = Math.min(beforeRows.length, afterRows.length);
      const changedCells: ChangedCell[] = [];

      for (let rowIndex = 0; rowIndex < sharedRowCount; rowIndex += 1) {
        for (const header of headers) {
          const previousValue = beforeRows[rowIndex]?.[header] ?? null;
          const nextValue = afterRows[rowIndex]?.[header] ?? null;

          if (previousValue !== nextValue) {
            changedCells.push({
              rowIndex: rowIndex + 2,
              column: header,
              before: previousValue,
              after: nextValue
            });
          }
        }
      }

      return [
        sheetName,
        {
          addedRows: afterRows.slice(beforeRows.length),
          changedCells
        }
      ];
    })
  );
}
