export type SnapshotScalar = boolean | null | number | string;

export interface SheetSnapshot {
  headers: string[];
  rows: Record<string, SnapshotScalar>[];
  values: SnapshotScalar[][];
  headerBackgrounds?: string[];
  protections?: Array<{
    rangeA1: string;
    description: string;
    warningOnly: boolean;
  }>;
}

export interface WorkbookSnapshot {
  sheets: Record<string, SheetSnapshot>;
}

function normalizeCellValue(value: unknown): SnapshotScalar {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (value === undefined) {
    return null;
  }

  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "number" ||
    typeof value === "string"
  ) {
    return value;
  }

  return JSON.stringify(value);
}

export function createWorkbookSnapshot(
  sheets: Record<string, unknown[][]>,
  metadata: Record<
    string,
    {
      headerBackgrounds?: string[];
      protections?: Array<{
        rangeA1: string;
        description: string;
        warningOnly: boolean;
      }>;
    }
  > = {}
): WorkbookSnapshot {
  const snapshotSheets = Object.fromEntries(
    Object.entries(sheets).map(([sheetName, rawValues]) => {
      const values = rawValues.map((row) => row.map((value) => normalizeCellValue(value)));
      const [headerRow = []] = rawValues;
      const widestRowLength = rawValues.reduce(
        (max, row) => Math.max(max, row.length),
        headerRow.length
      );
      const headers = Array.from({ length: widestRowLength }, (_, index) => {
        const value = headerRow[index];
        return typeof value === "string" && value.length > 0 ? value : `Column ${index + 1}`;
      });
      const rows = values.slice(1).map((row) =>
        Object.fromEntries(
          headers.map((header, index) => [header, row[index] ?? null])
        )
      );

      return [
        sheetName,
        {
          headers,
          rows,
          values,
          headerBackgrounds: metadata[sheetName]?.headerBackgrounds ?? [],
          protections: metadata[sheetName]?.protections ?? []
        }
      ];
    })
  );

  return {
    sheets: snapshotSheets
  };
}
