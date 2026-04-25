import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHmac } from "node:crypto";
import vm from "node:vm";
import { normalizeTraceEvent, type TraceEvent } from "./event-trace";
import { diffWorkbookSnapshots, type WorkbookDiff } from "./sheet-diff";
import { createWorkbookSnapshot, type WorkbookSnapshot } from "./sheet-snapshot";
import type { ScenarioDefinition } from "../scenarios/types";
const workspaceRoot = process.cwd();
const scriptRoot = resolve(workspaceRoot, "0408");

const defaultScriptFiles = [
  "Constants.js",
  "Utils.js",
  "PropertyService.js",
  "RegistryService.js",
  "ClientContextService.js",
  "SheetService.js",
  "ConfigService.js",
  "ValidationService.js",
  "LogService.js",
  "SecurityService.js",
  "ReferrerService.js",
  "ProspectService.js",
  "JobService.js",
  "EmailService.js",
  "ReferralService.js",
  "QRService.js",
  "Setup.js",
  "Main.js",
  "TriggerService.js",
  "SmsPlaceholderService.js",
  "TemplateService.js",
  "Code.js"
];

type CellValue = unknown;

interface HarnessOptions {
  scriptFiles?: string[];
  autoLoad?: boolean;
}

interface CreateWorkbookOptions {
  id?: string;
  name: string;
  sheetNames?: string[];
}

interface BootstrapClientOptions {
  clientId?: string;
  clientName?: string;
  adminEmail?: string;
  backupAdminEmails?: string[];
  approvedLibraryVersion?: string;
  environment?: string;
  featureFlags?: string[];
  intakeDomain?: string;
  seedData?: boolean;
}

type PromptResponse = {
  button: string;
  responseText: string;
};

type EventRecorder = (event: {
  source: string;
  action: string;
  sheetName?: string;
  at?: Date | string;
  detail?: Record<string, unknown>;
}) => void;

interface ScenarioRunReport {
  clientContext: ReturnType<ReturnType<typeof createAppsScriptHarness>["bootstrapClient"]>["clientContext"];
  fixture: Record<string, unknown>;
  result: unknown;
  error: unknown;
  before: Record<string, WorkbookSnapshot>;
  after: Record<string, WorkbookSnapshot>;
  diff: Record<string, WorkbookDiff>;
  events: TraceEvent[];
}

function makeIterator<T>(items: T[]) {
  let index = 0;
  return {
    hasNext() {
      return index < items.length;
    },
    next() {
      return items[index++];
    }
  };
}

function columnToNumber(column: string) {
  return column
    .toUpperCase()
    .split("")
    .reduce((total, char) => total * 26 + (char.charCodeAt(0) - 64), 0);
}

function parseA1Notation(a1: string) {
  const [start, end] = a1.split(":");
  const startMatch = /^([A-Z]+)(\d+)$/i.exec(start.trim());
  if (!startMatch) {
    throw new Error(`Unsupported A1 notation: ${a1}`);
  }

  const startRow = Number(startMatch[2]);
  const startCol = columnToNumber(startMatch[1]);

  if (!end) {
    return { row: startRow, col: startCol, numRows: 1, numCols: 1 };
  }

  const endMatch = /^([A-Z]+)(\d+)$/i.exec(end.trim());
  if (!endMatch) {
    throw new Error(`Unsupported A1 notation: ${a1}`);
  }

  const endRow = Number(endMatch[2]);
  const endCol = columnToNumber(endMatch[1]);

  return {
    row: startRow,
    col: startCol,
    numRows: endRow - startRow + 1,
    numCols: endCol - startCol + 1
  };
}

class FakeBlob {
  constructor(
    public content: string,
    public contentType: string,
    public name: string
  ) {}

  setName(name: string) {
    this.name = name;
    return this;
  }
}

class FakeRange {
  constructor(
    private readonly sheet: FakeSheet,
    private readonly row: number,
    private readonly col: number,
    private readonly numRows: number,
    private readonly numCols: number
  ) {}

  getValue() {
    return this.sheet.getCell(this.row, this.col);
  }

  setValue(value: CellValue) {
    this.sheet.setValueAt(this.row, this.col, value);
    return this;
  }

  getValues() {
    const rows: CellValue[][] = [];
    for (let rowOffset = 0; rowOffset < this.numRows; rowOffset += 1) {
      const row: CellValue[] = [];
      for (let colOffset = 0; colOffset < this.numCols; colOffset += 1) {
        row.push(this.sheet.getCell(this.row + rowOffset, this.col + colOffset));
      }
      rows.push(row);
    }
    return rows;
  }

  setValues(values: CellValue[][]) {
    this.sheet.setValuesAt(this.row, this.col, values);
    return this;
  }

  clearContent() {
    this.sheet.clearRangeContent(this.row, this.col, this.numRows, this.numCols);
    return this;
  }

  setBackground(color: string) {
    this.sheet.setBackgroundAt(this.row, this.col, 1, 1, color);
    return this;
  }

  setBackgrounds(colors: string[][]) {
    this.sheet.setBackgroundsAt(this.row, this.col, colors);
    return this;
  }

  getBackgrounds() {
    return this.sheet.getBackgrounds(this.row, this.col, this.numRows, this.numCols);
  }

  getA1Notation() {
    function colLetter(col: number): string {
      let result = "";
      let value = col;
      while (value > 0) {
        const rem = (value - 1) % 26;
        result = String.fromCharCode(65 + rem) + result;
        value = Math.floor((value - 1) / 26);
      }
      return result;
    }
    const start = `${colLetter(this.col)}${this.row}`;
    if (this.numRows === 1 && this.numCols === 1) return start;
    const end = `${colLetter(this.col + this.numCols - 1)}${this.row + this.numRows - 1}`;
    return `${start}:${end}`;
  }

  protect() {
    const a1 = this.getA1Notation();
    const protection = {
      description: "",
      warningOnly: false,
      setDescription(d: string) { this.description = d; return this; },
      setWarningOnly(w: boolean) { this.warningOnly = w; return this; },
      addEditors(_emails: string[]) { return this; },
      removeEditors(_emails: string[]) { return this; },
      getWarningOnly() { return this.warningOnly; },
      getDescription() { return this.description; },
      getRange() { return { getA1Notation() { return a1; } }; },
      remove: () => { this.sheet.removeProtectionByA1_(a1); }
    };
    this.sheet.addProtection_(protection);
    return protection;
  }
}

class FakeSheet {
  private cells: CellValue[][] = [];
  private backgrounds: string[][] = [];

  constructor(
    public readonly name: string,
    private readonly recordEvent: EventRecorder
  ) {}

  getName() {
    return this.name;
  }

  private ensureSize(row: number, col: number) {
    while (this.cells.length < row) {
      this.cells.push([]);
    }
    while (this.cells[row - 1].length < col) {
      this.cells[row - 1].push("");
    }
  }

  getCell(row: number, col: number) {
    return this.cells[row - 1]?.[col - 1] ?? "";
  }

  setValueAt(row: number, col: number, value: CellValue) {
    this.ensureSize(row, col);
    this.cells[row - 1][col - 1] = value;
    this.recordEvent({
      source: "SpreadsheetApp",
      action: "setValue",
      sheetName: this.name,
      detail: {
        row,
        col,
        value
      }
    });
  }

  appendRow(values: CellValue[]) {
    this.cells.push([...values]);
    this.recordEvent({
      source: "SpreadsheetApp",
      action: "appendRow",
      sheetName: this.name,
      detail: {
        values
      }
    });
    return this;
  }

  setValuesAt(row: number, col: number, values: CellValue[][]) {
    for (let rowOffset = 0; rowOffset < values.length; rowOffset += 1) {
      for (let colOffset = 0; colOffset < values[rowOffset].length; colOffset += 1) {
        this.ensureSize(row + rowOffset, col + colOffset);
        this.cells[row + rowOffset - 1][col + colOffset - 1] = values[rowOffset][colOffset];
      }
    }
    this.recordEvent({
      source: "SpreadsheetApp",
      action: "setValues",
      sheetName: this.name,
      detail: {
        row,
        col,
        values
      }
    });
    return this;
  }

  clearRangeContent(row: number, col: number, numRows: number, numCols: number) {
    for (let rowOffset = 0; rowOffset < numRows; rowOffset += 1) {
      for (let colOffset = 0; colOffset < numCols; colOffset += 1) {
        this.ensureSize(row + rowOffset, col + colOffset);
        this.cells[row + rowOffset - 1][col + colOffset - 1] = "";
      }
    }
    this.recordEvent({
      source: "SpreadsheetApp",
      action: "clearContent",
      sheetName: this.name,
      detail: {
        row,
        col,
        numRows,
        numCols
      }
    });
    return this;
  }

  private ensureBackground(row: number, col: number) {
    while (this.backgrounds.length < row) {
      this.backgrounds.push([]);
    }
    while (this.backgrounds[row - 1].length < col) {
      this.backgrounds[row - 1].push("");
    }
  }

  setBackgroundAt(row: number, col: number, numRows: number, numCols: number, color: string) {
    for (let rowOffset = 0; rowOffset < numRows; rowOffset += 1) {
      for (let colOffset = 0; colOffset < numCols; colOffset += 1) {
        this.ensureBackground(row + rowOffset, col + colOffset);
        this.backgrounds[row + rowOffset - 1][col + colOffset - 1] = color;
      }
    }
    return this;
  }

  setBackgroundsAt(row: number, col: number, colors: string[][]) {
    for (let rowOffset = 0; rowOffset < colors.length; rowOffset += 1) {
      for (let colOffset = 0; colOffset < (colors[rowOffset] || []).length; colOffset += 1) {
        this.ensureBackground(row + rowOffset, col + colOffset);
        this.backgrounds[row + rowOffset - 1][col + colOffset - 1] = colors[rowOffset][colOffset];
      }
    }
    return this;
  }

  getBackground(row: number, col: number) {
    return this.backgrounds[row - 1]?.[col - 1] ?? "";
  }

  getBackgrounds(row: number, col: number, numRows: number, numCols: number) {
    const result: string[][] = [];
    for (let rowOffset = 0; rowOffset < numRows; rowOffset += 1) {
      const rowArr: string[] = [];
      for (let colOffset = 0; colOffset < numCols; colOffset += 1) {
        rowArr.push(this.getBackground(row + rowOffset, col + colOffset));
      }
      result.push(rowArr);
    }
    return result;
  }

  getHeaderBackgrounds() {
    const lastColumn = this.getLastColumn();
    if (lastColumn === 0) return [];
    return this.getBackgrounds(1, 1, 1, lastColumn)[0] ?? [];
  }

  getRange(rowOrA1: number | string, col?: number, numRows = 1, numCols = 1) {
    if (typeof rowOrA1 === "string") {
      const parsed = parseA1Notation(rowOrA1);
      return new FakeRange(this, parsed.row, parsed.col, parsed.numRows, parsed.numCols);
    }

    return new FakeRange(this, rowOrA1, col ?? 1, numRows, numCols);
  }

  getDataRange() {
    const lastRow = this.getLastRow();
    const lastColumn = this.getLastColumn();
    return new FakeRange(this, 1, 1, lastRow, lastColumn);
  }

  getLastRow() {
    for (let row = this.cells.length; row >= 1; row -= 1) {
      const hasValue = (this.cells[row - 1] || []).some(
        (value) => value !== "" && value !== undefined
      );
      if (hasValue) {
        return row;
      }
    }

    return 0;
  }

  getLastColumn() {
    let max = 0;
    for (const row of this.cells) {
      for (let index = row.length; index >= 1; index -= 1) {
        if (row[index - 1] !== "" && row[index - 1] !== undefined) {
          max = Math.max(max, index);
          break;
        }
      }
    }
    return max;
  }

  getValues() {
    return this.getDataRange().getValues();
  }

  getMaxRows() {
    return Math.max(this.cells.length, 1000);
  }

  private protections: Array<{
    description: string;
    warningOnly: boolean;
    getDescription(): string;
    getWarningOnly(): boolean;
    getRange(): { getA1Notation(): string };
    remove: () => void;
  }> = [];

  addProtection_(protection: typeof this.protections[0]) {
    this.protections.push(protection);
  }

  removeProtectionByA1_(a1: string) {
    this.protections = this.protections.filter((p) => p.getRange().getA1Notation() !== a1);
  }

  getProtections(_type?: unknown) {
    return [...this.protections];
  }

  insertSheet(name: string) {
    // Alias for FakeWorkbook.insertSheet — not valid when called directly on a sheet.
    // Kept here for any GAS code that calls sheet.insertSheet() incorrectly; returns void.
    return undefined;
  }
}

class FakeWorkbook {
  private sheets = new Map<string, FakeSheet>();

  constructor(
    public readonly id: string,
    private name: string,
    private readonly recordEvent: EventRecorder,
    sheetNames: string[] = ["Sheet1"]
  ) {
    for (const sheetName of sheetNames) {
      this.insertSheet(sheetName, true);
    }
  }

  getId() {
    return this.id;
  }

  getName() {
    return this.name;
  }

  setName(name: string) {
    this.name = name;
    return this;
  }

  getSheetByName(name: string) {
    return this.sheets.get(name) ?? null;
  }

  insertSheet(name: string, silent = false) {
    const sheet = new FakeSheet(name, this.recordEvent);
    this.sheets.set(name, sheet);
    if (!silent) {
      this.recordEvent({
        source: "SpreadsheetApp",
        action: "insertSheet",
        sheetName: name,
        detail: {
          workbookId: this.id
        }
      });
    }
    return sheet;
  }

  getSheets() {
    return [...this.sheets.values()];
  }

  deleteSheet(sheetOrName: FakeSheet | string) {
    const name = typeof sheetOrName === "string" ? sheetOrName : sheetOrName.getName();
    const sheet = this.sheets.get(name);
    if (!sheet) {
      throw new Error(`Sheet not found: ${name}`);
    }
    this.sheets.delete(name);
    this.recordEvent({
      source: "SpreadsheetApp",
      action: "deleteSheet",
      sheetName: name,
      detail: {
        workbookId: this.id
      }
    });
    return sheet;
  }
}

class FakeDriveFile {
  public readonly url: string;
  public readonly parents = new Set<FakeDriveFolder>();
  public readonly viewers: string[] = [];
  public readonly editors: string[] = [];

  constructor(
    public readonly id: string,
    private name: string,
    public blob: FakeBlob | null = null,
    private readonly recordEvent?: EventRecorder
  ) {
    this.url = `https://drive.test/file/${id}`;
  }

  getId() {
    return this.id;
  }

  getName() {
    return this.name;
  }

  setName(name: string) {
    this.name = name;
    return this;
  }

  getUrl() {
    return this.url;
  }

  getParents() {
    return makeIterator([...this.parents]);
  }

  addViewer(email: string) {
    this.viewers.push(email);
    this.recordEvent?.({
      source: "DriveApp",
      action: "addViewer",
      detail: {
        fileId: this.id,
        email
      }
    });
    return this;
  }

  addEditor(email: string) {
    this.editors.push(email);
    this.recordEvent?.({
      source: "DriveApp",
      action: "addEditor",
      detail: {
        fileId: this.id,
        email
      }
    });
    return this;
  }
}

class FakeDriveFolder {
  public readonly files = new Set<FakeDriveFile>();
  public readonly folders = new Set<FakeDriveFolder>();

  constructor(
    public readonly id: string,
    private readonly name: string,
    private readonly recordEvent: EventRecorder
  ) {}

  getId() {
    return this.id;
  }

  getName() {
    return this.name;
  }

  addFile(file: FakeDriveFile) {
    this.files.add(file);
    file.parents.add(this);
    return this;
  }

  removeFile(file: FakeDriveFile) {
    this.files.delete(file);
    file.parents.delete(this);
    return this;
  }

  createFolder(name: string) {
    const folder = new FakeDriveFolder(
      `folder-${Math.random().toString(36).slice(2, 10)}`,
      name,
      this.recordEvent
    );
    this.folders.add(folder);
    this.recordEvent({
      source: "DriveApp",
      action: "createFolder",
      detail: {
        parentFolderId: this.id,
        folderName: name
      }
    });
    return folder;
  }

  getFoldersByName(name: string) {
    return makeIterator([...this.folders].filter((folder) => folder.getName() === name));
  }

  createFile(blob: FakeBlob) {
    const file = new FakeDriveFile(
      `file-${Math.random().toString(36).slice(2, 10)}`,
      blob.name,
      blob,
      this.recordEvent
    );
    this.addFile(file);
    this.recordEvent({
      source: "DriveApp",
      action: "createFile",
      detail: {
        folderId: this.id,
        fileId: file.getId(),
        fileName: blob.name,
        contentType: blob.contentType
      }
    });
    return file;
  }

  getFilesByName(name: string) {
    return makeIterator([...this.files].filter((file) => file.getName() === name));
  }
}

function buildRegistryHeaderRow() {
  return [
    "Client ID",
    "Client Name",
    "Primary Admin Email",
    "Backup Admin Emails",
    "Primary Folder ID",
    "Environment",
    "Lifecycle Status",
    "Feature Flags",
    "Approved Library Version",
    "Intake Domain",
    "Master Data ID",
    "Configs ID",
    "Email Settings ID",
    "Logs ID",
    "Setup Date",
    "Last Activity",
    "Notes"
  ];
}

function buildTokenIndexHeaderRow() {
  return [
    "Friendly Referral Token",
    "Client ID",
    "Master Data ID"
  ];
}

export function createAppsScriptHarness(options: HarnessOptions = {}) {
  const workbooks = new Map<string, FakeWorkbook>();
  const folders = new Map<string, FakeDriveFolder>();
  const files = new Map<string, FakeDriveFile>();
  const events: TraceEvent[] = [];
  const scriptProperties = new Map<string, string>();
  const alerts: string[] = [];
  const menus: Array<{ title: string; items: Array<{ type: string; label?: string; action?: string }> }> = [];
  const prompts: Array<{ title: string; prompt: string; buttonSet: string }> = [];
  const promptResponses: PromptResponse[] = [];
  const sentEmails: Array<{
    to: string;
    subject: string;
    body: string;
    options?: Record<string, unknown>;
  }> = [];
  const deletedTriggers: Array<{ getHandlerFunction(): string }> = [];
  const createdTriggers: Array<Record<string, unknown>> = [];
  const fetchLog: string[] = [];

  let uuidCounter = 1;
  let uuidQueue: string[] = [];
  let activeEmail = "admin@example.com";
  let effectiveEmail = "admin@example.com";
  let mailQuota = 100;
  let fetchImpl: ((url: string) => any) | null = null;
  let sendEmailImpl:
    | ((to: string, subject: string, body: string, options?: Record<string, unknown>) => void)
    | null = null;
  let scriptServiceUrl = "https://script.google.com/macros/s/test-deployment/exec";
  let lockFailureCount = 0;
  let uiUnavailableMessage: string | null = null;
  const cacheStore = new Map<string, { value: string; expiresAt: number }>();

  function nowMs() {
    return Date.now();
  }

  function clearExpiredCacheEntries() {
    for (const [key, entry] of cacheStore.entries()) {
      if (entry.expiresAt <= nowMs()) {
        cacheStore.delete(key);
      }
    }
  }

  function getCacheValue(key: string) {
    clearExpiredCacheEntries();
    return cacheStore.get(key)?.value ?? null;
  }

  function putCacheValue(key: string, value: string, expirationSeconds = 600) {
    cacheStore.set(key, {
      value: String(value),
      expiresAt: nowMs() + Math.max(1, expirationSeconds) * 1000
    });
  }

  function recordEvent(event: Parameters<EventRecorder>[0]) {
    events.push(normalizeTraceEvent(event));
  }

  function nextUuid() {
    if (uuidQueue.length > 0) {
      return uuidQueue.shift()!;
    }
    const value = String(uuidCounter++).padStart(12, "0");
    return `00000000-0000-4000-8000-${value}`;
  }

  function ensureFolder(id: string, name = id) {
    if (!folders.has(id)) {
      folders.set(id, new FakeDriveFolder(id, name, recordEvent));
    }
    return folders.get(id)!;
  }

  function ensureFile(id: string, name = id, blob: FakeBlob | null = null) {
    if (!files.has(id)) {
      files.set(id, new FakeDriveFile(id, name, blob, recordEvent));
    }
    return files.get(id)!;
  }

  function createWorkbook({ id, name, sheetNames }: CreateWorkbookOptions) {
    const workbookId = id ?? `workbook-${nextUuid().slice(-8)}`;
    if (workbooks.has(workbookId)) {
      // Idempotent — return the existing workbook rather than wiping its data.
      return workbooks.get(workbookId)!;
    }
    const workbook = new FakeWorkbook(workbookId, name, recordEvent, sheetNames);
    workbooks.set(workbookId, workbook);
    ensureFile(workbookId, name);
    return workbook;
  }

  function setSheetValues(workbookId: string, sheetName: string, values: CellValue[][]) {
    const workbook = workbooks.get(workbookId);
    if (!workbook) {
      throw new Error(`Workbook not found: ${workbookId}`);
    }
    let sheet = workbook.getSheetByName(sheetName);
    if (!sheet) {
      sheet = workbook.insertSheet(sheetName);
    }
    sheet.getRange(1, 1, values.length, values[0]?.length ?? 1).setValues(values);
    return sheet;
  }

  function snapshotWorkbook(workbookId: string) {
    const workbook = workbooks.get(workbookId);
    if (!workbook) {
      throw new Error(`Workbook not found: ${workbookId}`);
    }

    const sheetEntries = Object.fromEntries(
      workbook.getSheets().map((sheet) => [sheet.getName(), sheet.getValues()])
    );

    const metadata = Object.fromEntries(
      workbook.getSheets().map((sheet) => {
        const lastColumn = sheet.getLastColumn();
        const headerBackgrounds =
          lastColumn > 0 ? sheet.getBackgrounds(1, 1, 1, lastColumn)[0] ?? [] : [];
        const protections = (sheet.getProtections() ?? []).map((p) => ({
          rangeA1: p.getRange().getA1Notation(),
          description: p.getDescription(),
          warningOnly: p.getWarningOnly()
        }));
        return [sheet.getName(), { headerBackgrounds, protections }];
      })
    );

    return createWorkbookSnapshot(sheetEntries, metadata);
  }

  function snapshotClientWorkbooks(client: {
    registryId?: string;
    masterDataId?: string;
    configsId?: string;
    emailSettingsId?: string;
    logsId?: string;
  }) {
    const workbookIds = [
      client.registryId,
      client.masterDataId,
      client.configsId,
      client.emailSettingsId,
      client.logsId
    ].filter((value): value is string => Boolean(value));

    return Object.fromEntries(workbookIds.map((workbookId) => [workbookId, snapshotWorkbook(workbookId)]));
  }

  function diffClientWorkbooks(
    before: Record<string, WorkbookSnapshot>,
    after: Record<string, WorkbookSnapshot>
  ) {
    const workbookIds = new Set([...Object.keys(before), ...Object.keys(after)]);
    return Object.fromEntries(
      [...workbookIds].map((workbookId) => [
        workbookId,
        diffWorkbookSnapshots(
          before[workbookId] ?? { sheets: {} },
          after[workbookId] ?? { sheets: {} }
        )
      ])
    );
  }

  function resolveSeedFixturePath(seed?: string) {
    if (!seed || seed === "base-client") {
      return resolve(workspaceRoot, "tests/0408/fixtures/base-client.json");
    }

    if (seed.includes("/") || seed.includes("\\") || seed.endsWith(".json")) {
      return resolve(workspaceRoot, seed);
    }

    return resolve(workspaceRoot, "tests/0408/fixtures", `${seed}.json`);
  }

  function buildSignedScenarioEnvelope(
    scenario: ScenarioDefinition,
    payload: Record<string, unknown>,
    iteration: number
  ) {
    const envelope = JSON.parse(JSON.stringify(payload)) as Record<string, unknown>;
    if (!envelope.timestamp || envelope.timestamp === "__NOW__") {
      envelope.timestamp = new Date().toISOString();
    }
    const innerPayload =
      envelope.payload && typeof envelope.payload === "object"
        ? { ...(envelope.payload as Record<string, unknown>) }
        : {};
    const nonceBase = String(envelope.nonce ?? `scenario-nonce-${scenario.name}`);
    const reuseNonce = envelope.reuseNonce === true;
    const nonce = reuseNonce ? nonceBase : `${nonceBase}-${iteration + 1}`;
    envelope.nonce = nonce;
    envelope.payload = innerPayload;

    if (!envelope.signature || envelope.signature === "__AUTO__") {
      const secret =
        scriptProperties.get("SENDLY_SIGNING_SECRET") ?? "sendly-phase-c-test-secret";
      envelope.signature = createHmac("sha256", secret)
        .update(`${envelope.timestamp}.${nonce}.${JSON.stringify(innerPayload)}`)
        .digest("hex");
    }

    return {
      postData: {
        contents: JSON.stringify(envelope)
      }
    };
  }

  function loadScenarioFixture(scenario: ScenarioDefinition) {
    const fixturePath = resolve(workspaceRoot, scenario.fixture);
    const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as {
      seed?: string;
      prospects?: Array<Record<string, unknown>>;
      referrers?: Array<Record<string, unknown>>;
      sessionEmail?: string;
      scriptProperties?: Record<string, string>;
      removeSheets?: Array<{
        workbookRole?: string;
        sheetName?: string;
      }>;
    };
    const payloadObject =
      scenario.payload && typeof scenario.payload === "object" ? scenario.payload : {};
    const payloadRecord = payloadObject as Record<string, unknown>;
    const seedFixturePath = resolveSeedFixturePath(fixture.seed);
    const baseClient = JSON.parse(readFileSync(seedFixturePath, "utf8")) as BootstrapClientOptions;
    const client = harness.bootstrapClient({
      ...baseClient,
      seedData: true
    });

    if (fixture.sessionEmail) {
      harness.setActiveEmail(fixture.sessionEmail);
      harness.setEffectiveEmail(fixture.sessionEmail);
    }

    const masterWorkbook = workbooks.get(client.masterDataId);
    if (!masterWorkbook) {
      throw new Error(`Workbook not found for scenario: ${client.masterDataId}`);
    }

    const referrersSheet = masterWorkbook.getSheetByName("Referrers");
    const prospectsSheet = masterWorkbook.getSheetByName("Prospects");
    if (!referrersSheet || !prospectsSheet) {
      throw new Error("Missing seeded sheets in scenario harness");
    }

    if (Array.isArray(fixture.referrers)) {
      for (const referrer of fixture.referrers) {
        const token = String(referrer.referralToken ?? "VALIDTOKEN1");
        const firstName = String(referrer.firstName ?? "Ava");
        const lastName = String(referrer.lastName ?? "Stone");
        const email = String(referrer.email ?? "ava@example.com");
        const phone = String(referrer.phone ?? "5551234567");
        const propertyAddress = String(referrer.propertyAddress ?? "1 Main St");
        referrersSheet.appendRow([
          referrer.customerId ?? "CUST-001",
          firstName,
          lastName,
          email,
          phone,
          referrer.category ?? "Standard Customers",
          propertyAddress,
          token,
          referrer.internalSecureId ?? "SECURE-001",
          referrer.referralLink ?? `https://referrals.example.com/?ref=${token}`,
          referrer.qrDriveLink ?? "https://drive.test/file/qr-001",
          referrer.linkGenerated ?? true,
          referrer.qrGenerated ?? true,
          referrer.welcomeEmailSent ?? false,
          referrer.status ?? "Invited",
          referrer.referralCount ?? 0,
          referrer.conversionCount ?? 0,
          referrer.conversionRate ?? 0
        ]);
      }
    }

    if (Array.isArray(fixture.prospects)) {
      for (const prospect of fixture.prospects) {
        prospectsSheet.appendRow([
          prospect.submissionId ?? "SUB-00000000",
          prospect.receivedAt ? new Date(String(prospect.receivedAt)) : new Date("2026-04-08T10:00:00.000Z"),
          prospect.referralToken ?? "VALIDTOKEN1",
          prospect.internalSecureId ?? "SECURE-001",
          prospect.refCustomerId ?? "CUST-001",
          prospect.refFirstName ?? "Ava",
          prospect.refLastName ?? "Stone",
          prospect.firstName ?? "Ava",
          prospect.lastName ?? "Stone",
          prospect.email ?? "ava@example.com",
          prospect.phone ?? "5551234567",
          prospect.propertyAddress ?? "1 Main St",
          prospect.comments ?? "Need a quote",
          prospect.status ?? "Submitted",
          prospect.confirmationEmailSent ?? false,
          prospect.followUp1Sent ?? false,
          prospect.followUp2Sent ?? false,
          prospect.webhookPosted ?? false,
          prospect.rewardStatus ?? "None",
          prospect.rewardIssued ?? false,
          prospect.rewardNotificationSent ?? false,
          prospect.duplicateCheckResult ?? "Clean",
          prospect.suspiciousFlags ?? "",
          prospect.propertyType ?? "",
          prospect.propertyIndex ?? "",
          prospect.isPrimaryProtest ?? "",
          prospect.mailingAddress ?? "",
          prospect.submitterRole ?? "",
          prospect.termsAgreedAt ?? "",
          prospect.idempotencyKey ?? "",
          prospect.sourceIpHash ?? "",
          prospect.requestFingerprint ?? "",
          prospect.selfReportedReferral ?? ""
        ]);
      }
    }

    if (fixture.scriptProperties) {
      harness.setScriptProperties(fixture.scriptProperties);
    }
    if (scenario.functionName === "doPost" && !scriptProperties.has("SENDLY_SIGNING_SECRET")) {
      harness.setScriptProperty("SENDLY_SIGNING_SECRET", "sendly-phase-c-test-secret");
      harness.setScriptProperty("ENVIRONMENT", "sandbox");
    }

    if (Array.isArray(fixture.removeSheets)) {
      for (const removal of fixture.removeSheets) {
        if (!removal?.workbookRole || !removal?.sheetName) {
          continue;
        }
        const workbook = harness.call<FakeWorkbook>(
          "getWorkbookByRole",
          client.clientContext,
          removal.workbookRole
        );
        workbook.deleteSheet(removal.sheetName);
      }
    }

    return client;
  }

  const ui = {
    Button: {
      OK: "ok",
      CANCEL: "cancel"
    },
    ButtonSet: {
      OK_CANCEL: "ok_cancel"
    },
    alert(message: string) {
      alerts.push(String(message));
      return ui.Button.OK;
    },
    prompt(title: string, promptOrButtonSet: string, maybeButtonSet?: string) {
      const promptText = maybeButtonSet ? promptOrButtonSet : "";
      const buttonSet = maybeButtonSet ?? promptOrButtonSet;
      prompts.push({ title, prompt: promptText, buttonSet });
      const response = promptResponses.shift() ?? {
        button: ui.Button.CANCEL,
        responseText: ""
      };
      return {
        getSelectedButton() {
          return response.button;
        },
        getResponseText() {
          return response.responseText;
        }
      };
    },
    createMenu(title: string) {
      const menu = {
        title,
        items: [] as Array<{ type: string; label?: string; action?: string }>,
        addItem(label: string, action: string) {
          menu.items.push({ type: "item", label, action });
          return menu;
        },
        addSeparator() {
          menu.items.push({ type: "separator" });
          return menu;
        },
        addToUi() {
          menus.push(menu);
          return menu;
        }
      };
      return menu;
    },
    showSidebar(output: unknown) {
      return output;
    }
  };

  const scriptPropertiesApi = {
    getProperty(key: string) {
      return scriptProperties.get(key) ?? null;
    },
    setProperty(key: string, value: string) {
      scriptProperties.set(key, String(value));
      return scriptPropertiesApi;
    },
    setProperties(map: Record<string, string>, deleteOthers = false) {
      if (deleteOthers) {
        scriptProperties.clear();
      }
      Object.entries(map).forEach(([key, value]) => {
        scriptProperties.set(key, String(value));
      });
      return scriptPropertiesApi;
    },
    deleteProperty(key: string) {
      scriptProperties.delete(key);
      return scriptPropertiesApi;
    },
    getProperties() {
      return Object.fromEntries(scriptProperties.entries());
    }
  };

  const scriptCacheApi = {
    get(key: string) {
      return getCacheValue(key);
    },
    put(key: string, value: string, expirationSeconds?: number) {
      putCacheValue(key, value, expirationSeconds);
      return scriptCacheApi;
    },
    remove(key: string) {
      cacheStore.delete(key);
      return scriptCacheApi;
    }
  };

  const scriptLockApi = {
    waitLock(timeoutMs: number) {
      recordEvent({
        source: "LockService",
        action: "waitLock",
        detail: { timeoutMs }
      });
      if (lockFailureCount > 0) {
        lockFailureCount -= 1;
        throw new Error("Lock timeout");
      }
      return true;
    },
    releaseLock() {
      recordEvent({
        source: "LockService",
        action: "releaseLock"
      });
      return true;
    }
  };

  const SpreadsheetApp = {
    ProtectionType: { RANGE: "RANGE", SHEET: "SHEET" },
    openById(id: string) {
      const workbook = workbooks.get(id);
      if (!workbook) {
        throw new Error(`Spreadsheet not found: ${id}`);
      }
      return workbook;
    },
    open(file: FakeDriveFile) {
      return SpreadsheetApp.openById(file.getId());
    },
    create(name: string) {
      return createWorkbook({ name });
    },
    getUi() {
      if (uiUnavailableMessage) {
        throw new Error(uiUnavailableMessage);
      }
      return ui;
    }
  };

  const DriveApp = {
    getFolderById(id: string) {
      const folder = folders.get(id);
      if (!folder) {
        throw new Error(`Folder not found: ${id}`);
      }
      return folder;
    },
    getFileById(id: string) {
      const file = files.get(id);
      if (!file) {
        throw new Error(`File not found: ${id}`);
      }
      return file;
    }
  };

  const MailApp = {
    getRemainingDailyQuota() {
      return mailQuota;
    }
  };

  const GmailApp = {
    sendEmail(to: string, subject: string, body: string, options?: Record<string, unknown>) {
      if (sendEmailImpl) {
        sendEmailImpl(to, subject, body, options);
      }
      recordEvent({
        source: "GmailApp",
        action: "sendEmail",
        detail: {
          to,
          subject,
          body,
          options: options ?? {}
        }
      });
      sentEmails.push({ to, subject, body, options });
    }
  };

  const UrlFetchApp = {
    fetch(url: string) {
      fetchLog.push(url);
      recordEvent({
        source: "UrlFetchApp",
        action: "fetch",
        detail: {
          url
        }
      });
      if (!fetchImpl) {
        throw new Error(`No fetch implementation registered for ${url}`);
      }
      return fetchImpl(url);
    }
  };

  const ScriptApp = {
    getService() {
      return {
        getUrl() {
          return scriptServiceUrl;
        }
      };
    },
    getOAuthToken() {
      return "test-oauth-token";
    },
    newTrigger(handlerFunction: string) {
      const triggerConfig: Record<string, unknown> = {
        handlerFunction
      };
      return {
        timeBased() {
          return this;
        },
        everyWeeks(value: number) {
          triggerConfig.everyWeeks = value;
          return this;
        },
        everyDays(value: number) {
          triggerConfig.everyDays = value;
          return this;
        },
        atHour(value: number) {
          triggerConfig.atHour = value;
          return this;
        },
        create() {
          const trigger = {
            ...triggerConfig,
            getHandlerFunction() {
              return handlerFunction;
            }
          };
          createdTriggers.push(trigger);
          recordEvent({
            source: "ScriptApp",
            action: "createTrigger",
            detail: {
              handlerFunction,
              config: triggerConfig
            }
          });
          return trigger;
        }
      };
    },
    getProjectTriggers() {
      return [...createdTriggers];
    },
    deleteTrigger(trigger: { getHandlerFunction(): string }) {
      deletedTriggers.push(trigger);
      const index = createdTriggers.indexOf(trigger as never);
      if (index >= 0) {
        createdTriggers.splice(index, 1);
      }
      recordEvent({
        source: "ScriptApp",
        action: "deleteTrigger",
        detail: {
          handlerFunction: trigger.getHandlerFunction()
        }
      });
    }
  };

  const CacheService = {
    getScriptCache() {
      return scriptCacheApi;
    }
  };

  const LockService = {
    getScriptLock() {
      return scriptLockApi;
    }
  };

  const Utilities = {
    getUuid() {
      return nextUuid();
    },
    formatDate(date: Date, _tz: string, format: string) {
      const year = date.getUTCFullYear();
      const month = String(date.getUTCMonth() + 1).padStart(2, "0");
      const day = String(date.getUTCDate()).padStart(2, "0");
      const hours = String(date.getUTCHours()).padStart(2, "0");
      const minutes = String(date.getUTCMinutes()).padStart(2, "0");
      const seconds = String(date.getUTCSeconds()).padStart(2, "0");
      if (format === "yyyy-MM-dd") {
        return `${year}-${month}-${day}`;
      }
      if (format === "yyyy-MM-dd HH:mm:ss") {
        return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
      }
      return `${year}-${month}-${day}`;
    },
    computeHmacSha256Signature(value: string, key: string) {
      const buffer = createHmac("sha256", key).update(String(value)).digest();
      return [...buffer.values()].map((byte) => (byte > 127 ? byte - 256 : byte));
    },
    newBlob(content: string, contentType: string, name: string) {
      return new FakeBlob(content, contentType, name);
    }
  };

  const HtmlService = {
    createHtmlOutputFromFile(fileName: string) {
      return {
        fileName,
        title: "",
        width: 0,
        setTitle(title: string) {
          this.title = title;
          return this;
        },
        setWidth(width: number) {
          this.width = width;
          return this;
        }
      };
    }
  };

  const ContentService = {
    MimeType: {
      JSON: "application/json"
    },
    createTextOutput(content = "") {
      let text = String(content);
      let mimeType: string | null = null;
      return {
        setContent(nextContent: string) {
          text = String(nextContent);
          return this;
        },
        getContent() {
          return text;
        },
        setMimeType(nextMimeType: string) {
          mimeType = nextMimeType;
          return this;
        },
        getMimeType() {
          return mimeType;
        }
      };
    }
  };

  const context = vm.createContext({
    console,
    SpreadsheetApp,
    DriveApp,
    CacheService,
    LockService,
    ContentService,
    PropertiesService: {
      getScriptProperties() {
        return scriptPropertiesApi;
      }
    },
    Session: {
      getActiveUser() {
        return {
          getEmail() {
            return activeEmail;
          }
        };
      },
      getEffectiveUser() {
        return {
          getEmail() {
            return effectiveEmail;
          }
        };
      },
      getScriptTimeZone() {
        return "UTC";
      }
    },
    MailApp,
    GmailApp,
    UrlFetchApp,
    Utilities,
    HtmlService,
    ScriptApp,
    Date,
    Math,
    JSON,
    __setTestSessionEmails(email: string) {
      activeEmail = email;
      effectiveEmail = email;
      return true;
    },
    __getTestSessionEmails() {
      return {
        activeEmail,
        effectiveEmail
      };
    }
  });

  context.global = context;
  context.globalThis = context;

  const harness = {
    context,
    alerts,
    menus,
    prompts,
    promptResponses,
    sentEmails,
    createdTriggers,
    deletedTriggers,
    fetchLog,
    workbooks,
    folders,
    files,
    scriptProperties,
    getEvents() {
      return [...events];
    },
    clearEvents() {
      events.length = 0;
      return harness;
    },
    getWorkbookSnapshot(workbookId: string) {
      return snapshotWorkbook(workbookId);
    },
    loadScripts(scriptFiles = options.scriptFiles ?? defaultScriptFiles) {
      for (const file of scriptFiles) {
        const source = readFileSync(resolve(scriptRoot, file), "utf8");
        vm.runInContext(source, context, { filename: file });
      }
      return harness;
    },
    call<T = unknown>(fnName: string, ...args: unknown[]) {
      const fn = context[fnName];
      if (typeof fn !== "function") {
        throw new Error(`Function not found in harness context: ${fnName}`);
      }
      return fn(...args) as T;
    },
    setActiveEmail(email: string) {
      activeEmail = email;
      return harness;
    },
    setEffectiveEmail(email: string) {
      effectiveEmail = email;
      return harness;
    },
    setMailQuota(value: number) {
      mailQuota = value;
      return harness;
    },
    setUuidSequence(sequence: string[]) {
      uuidQueue = [...sequence];
      return harness;
    },
    setFetchImplementation(impl: (url: string) => any) {
      fetchImpl = impl;
      return harness;
    },
    setScriptServiceUrl(url: string) {
      scriptServiceUrl = String(url);
      return harness;
    },
    setSendEmailImplementation(
      impl: (to: string, subject: string, body: string, options?: Record<string, unknown>) => void
    ) {
      sendEmailImpl = impl;
      return harness;
    },
    setScriptProperty(key: string, value: string) {
      scriptProperties.set(key, value);
      return harness;
    },
    setScriptProperties(map: Record<string, string>) {
      Object.entries(map).forEach(([key, value]) => {
        scriptProperties.set(key, value);
      });
      return harness;
    },
    setUiUnavailable(message = "Cannot call SpreadsheetApp.getUi() from this context.") {
      uiUnavailableMessage = String(message);
      return harness;
    },
    setUiAvailable() {
      uiUnavailableMessage = null;
      return harness;
    },
    setLockFailureCount(value: number) {
      lockFailureCount = Math.max(0, Number(value) || 0);
      return harness;
    },
    clearScriptCache() {
      cacheStore.clear();
      return harness;
    },
    ensureFolder,
    ensureFile,
    createWorkbook,
    setSheetValues,
    getSheetValues(workbookId: string, sheetName: string) {
      const workbook = workbooks.get(workbookId);
      const sheet = workbook?.getSheetByName(sheetName);
      if (!sheet) {
        throw new Error(`Sheet not found: ${workbookId}/${sheetName}`);
      }
      return sheet.getValues();
    },
    runScenario(scenario: ScenarioDefinition): ScenarioRunReport {
      const client = loadScenarioFixture(scenario);
      const before = snapshotClientWorkbooks(client);
      events.length = 0;

      let result: unknown;
      let error: unknown;
      try {
        const repeatCount = Math.max(1, Number(scenario.repeatCount ?? 1));
        for (let iteration = 0; iteration < repeatCount; iteration += 1) {
          let scenarioClientContext = client.clientContext;
          let scenarioPayload = scenario.payload;

          if (
            scenarioPayload &&
            typeof scenarioPayload === "object" &&
            !Array.isArray(scenarioPayload) &&
            Object.prototype.hasOwnProperty.call(scenarioPayload, "__clientContextOverrides")
          ) {
            const payloadObject = { ...(scenarioPayload as Record<string, unknown>) };
            const overrides =
              payloadObject.__clientContextOverrides &&
              typeof payloadObject.__clientContextOverrides === "object"
                ? (payloadObject.__clientContextOverrides as Record<string, unknown>)
                : {};
            scenarioClientContext = {
              ...client.clientContext,
              ...overrides
            };
            delete payloadObject.__clientContextOverrides;
            scenarioPayload = payloadObject;
          }

          if (
            scenario.functionName === "doPost" &&
            scenarioPayload &&
            typeof scenarioPayload === "object"
          ) {
            const event = buildSignedScenarioEnvelope(
              scenario,
              scenarioPayload as Record<string, unknown>,
              iteration
            );
            const rawResponse = harness.call<{
              getContent?: () => string;
              content?: string;
            }>(scenario.functionName, event);
            const content =
              typeof rawResponse.getContent === "function"
                ? rawResponse.getContent()
                : String(rawResponse.content ?? "");
            result = JSON.parse(content);
            continue;
          }

          if (
            scenario.functionName === "dispatchMenuAction" &&
            typeof scenarioPayload === "string"
          ) {
            result = harness.call(scenario.functionName, scenarioPayload);
            continue;
          }

          if (scenario.functionName === "renderTemplate") {
            const tplPayload = (scenarioPayload ?? {}) as {
              templateCode?: string;
              mergeData?: Record<string, unknown>;
            };
            result = harness.call(
              scenario.functionName,
              scenarioClientContext,
              tplPayload.templateCode,
              tplPayload.mergeData ?? {}
            );
            continue;
          }

          if (/Trigger$/.test(scenario.functionName)) {
            result = harness.call(scenario.functionName);
            continue;
          }

          if (
            [
              "masterSetupForClient",
              "sendWelcomeEmailsForClient",
              "generateReferralLinksForClient",
              "runScheduledFollowUps",
              "shareClientWorkbooks_"
            ].includes(scenario.functionName)
          ) {
            result = harness.call(scenario.functionName, scenarioClientContext);
            continue;
          }

          result = harness.call(scenario.functionName, scenarioClientContext, scenarioPayload);
        }
      } catch (thrown) {
        error = thrown;
      }

      const after = snapshotClientWorkbooks(client);
      const diff = diffClientWorkbooks(before, after);

      return {
        clientContext: client.clientContext,
        fixture: JSON.parse(readFileSync(resolve(workspaceRoot, scenario.fixture), "utf8")),
        result,
        error,
        before,
        after,
        diff,
        events: harness.getEvents()
      };
    },
    bootstrapClient(clientOptions: BootstrapClientOptions = {}) {
      const clientId = clientOptions.clientId ?? "client-001";
      const clientName = clientOptions.clientName ?? "Acme Realty";
      const adminEmail = clientOptions.adminEmail ?? "owner@example.com";
      const backupAdminEmails = clientOptions.backupAdminEmails ?? ["ops@example.com"];
      const approvedLibraryVersion = clientOptions.approvedLibraryVersion ?? "2026.04.08";
      const environment = clientOptions.environment ?? "DEV";
      const featureFlags = clientOptions.featureFlags ?? ["sms", "webhook"];
      const intakeDomain = clientOptions.intakeDomain ?? "referrals.example.com";
      const lifecycleStatus = clientOptions.lifecycleStatus ?? "Active";
      const registryId = "registry-001";
      const onboardingRootId = "folder-onboarding-root";
      const primaryFolderId = `folder-${clientId}`;
      const masterDataId = `master-${clientId}`;
      const configsId = `configs-${clientId}`;
      const emailSettingsId = `email-${clientId}`;
      const logsId = `logs-${clientId}`;

      ensureFolder(onboardingRootId, "Onboarding Root");
      const primaryFolder = ensureFolder(primaryFolderId, `${clientName} Workspace`);
      ensureFolder(logsId, "Logs Folder");
      folders.get(onboardingRootId)!.folders.add(primaryFolder);

      const registryWorkbook = createWorkbook({
        id: registryId,
        name: "Master Registry",
        sheetNames: ["Client Registry", "Token Index", "Audit Log"]
      });
      const masterData = createWorkbook({
        id: masterDataId,
        name: "Sendly - Master Data",
        sheetNames: ["Referrers", "Prospects"]
      });
      const configs = createWorkbook({
        id: configsId,
        name: "Sendly - Configs",
        sheetNames: ["Config", "Lookup Lists", "Dashboard"]
      });
      const emailSettings = createWorkbook({
        id: emailSettingsId,
        name: "Sendly - Email Settings",
        sheetNames: ["Templates", "Merge Variables", "Brand Settings"]
      });
      const logs = createWorkbook({
        id: logsId,
        name: "Sendly - Logs",
        sheetNames: ["System Log", "Errors", "Trigger Audit", "Job Status"]
      });
      primaryFolder.addFile(ensureFile(masterDataId, masterData.getName()));
      primaryFolder.addFile(ensureFile(configsId, configs.getName()));
      primaryFolder.addFile(ensureFile(emailSettingsId, emailSettings.getName()));
      primaryFolder.addFile(ensureFile(logsId, logs.getName()));

      const existingRegistrySheet = registryWorkbook.getSheetByName("Client Registry");
      if (existingRegistrySheet && existingRegistrySheet.getLastRow() >= 2) {
        // Registry already has at least one client — append this client's row
        existingRegistrySheet.appendRow([
          clientId,
          clientName,
          adminEmail,
          backupAdminEmails.join("; "),
          primaryFolderId,
          environment,
          lifecycleStatus,
          featureFlags.join("; "),
          approvedLibraryVersion,
          intakeDomain,
          masterDataId,
          configsId,
          emailSettingsId,
          logsId,
          new Date("2026-04-08T00:00:00.000Z"),
          new Date("2026-04-08T00:00:00.000Z"),
          "Seeded by test harness"
        ]);
      } else {
        setSheetValues(registryId, "Client Registry", [
          buildRegistryHeaderRow(),
          [
            clientId,
            clientName,
            adminEmail,
            backupAdminEmails.join("; "),
            primaryFolderId,
            environment,
            lifecycleStatus,
            featureFlags.join("; "),
            approvedLibraryVersion,
            intakeDomain,
            masterDataId,
            configsId,
            emailSettingsId,
            logsId,
            new Date("2026-04-08T00:00:00.000Z"),
            new Date("2026-04-08T00:00:00.000Z"),
            "Seeded by test harness"
          ]
        ]);
      }
      setSheetValues(registryId, "Token Index", [buildTokenIndexHeaderRow()]);
      setSheetValues(registryId, "Audit Log", [["Timestamp", "Client ID", "Event"]]);

      scriptProperties.set("MASTER_REGISTRY_ID", registryId);
      scriptProperties.set("ONBOARDING_ROOT_FOLDER_ID", onboardingRootId);
      scriptProperties.set("ENVIRONMENT", environment);
      scriptProperties.set("APPROVED_LIBRARY_VERSION", approvedLibraryVersion);
      scriptProperties.set("CLIENT_ID", clientId);

      if (clientOptions.seedData !== false) {
        harness.call("seedHeaders_", masterData, configs, emailSettings, logs);
        harness.call("seedDefaults_", configs, emailSettings);
      }

      return {
        clientId,
        registryId,
        onboardingRootId,
        primaryFolderId,
        masterDataId,
        configsId,
        emailSettingsId,
        logsId,
        clientContext: harness.call("getClientContext", clientId)
      };
    }
  };

  if (options.autoLoad !== false) {
    harness.loadScripts();
  }

  return harness;
}
