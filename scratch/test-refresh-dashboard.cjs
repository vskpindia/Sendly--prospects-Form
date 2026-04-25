const fs = require('fs');
const path = require('path');

// Load the target function
const logServiceCode = fs.readFileSync('0408/LogService.js', 'utf8');

// Mock AppsScript context
const mockClientContext = { clientId: 'client-001' };

const logs = [];
global.startJob = () => 'job-123';
global.updateJobProgress = (ctx, job, p, s, e, msg) => logs.push(`[Job Prog] processed:${p} skipped:${s} err:${e} msg:${msg}`);
global.completeJob = (ctx, job, p, s, e, msg) => logs.push(`[Job Done] processed:${p} skipped:${s} err:${e} msg:${msg}`);
global.failJob = (ctx, job, p, s, e, msg) => logs.push(`[Job Fail] msg:${msg}`);
global.logSystemEvent = (ctx, evt) => logs.push(`[SysLog] script:${evt.scriptName} notes:${evt.notes}`);
global.logError = (ctx, err) => logs.push(`[SysErr] rsn:${err.reason}`);
global.getBatchTimeBudgetMs_ = () => 999999;
global.getWorkbookRoles = () => ({ CONFIGS: 'configs' });
global.getSheetNames = () => ({ DASHBOARD: 'Dashboard' });

// Mock Headers
const refHeadersMap = { 'Customer ID': 1, 'Link Generated': 2, 'Referral Count': 3, 'Conversion Count': 4, 'Conversion Rate': 5 };
const proHeadersMap = { 'Submission ID': 1, 'Ref Customer ID': 2, 'Status': 3, 'Timestamp': 4 };
global.getHeaderMap = (sheet) => {
    if (sheet.name === 'Referrers') return refHeadersMap;
    if (sheet.name === 'Prospects') return proHeadersMap;
    return {};
};

// Mock Data
// Referrer Headers are row 0, Data is row 1 and 2
const refData = [
  ['Customer ID', 'Link Generated', 'Referral Count', 'Conversion Count', 'Conversion Rate'],
  ['CUST-A', true, '', '', ''],
  ['CUST-B', false, '', '', '']
];

// Prospect Data
const proData = [
  ['Submission ID', 'Ref Customer ID', 'Status', 'Timestamp'],
  ['SUB-1', 'CUST-A', 'Submitted', new Date()],
  ['SUB-2', 'CUST-A', 'Won', new Date()],       // 2 Referrals, 1 Won for A
  ['SUB-3', 'CUST-B', 'Won', new Date()],       // 1 Referral, 1 Won for B
  ['SUB-4', 'CUST-A', 'Submitted', new Date()]  // 3 Referrals, 1 Won for A Total
];

const mockRange = {
    setValues: (values) => {
        logs.push(`[setValues called on sheet] values: ` + JSON.stringify(values));
    },
    setValue: (val) => {
        logs.push(`[setValue called] val: ${val}`);
    }
};

const referrersSheet = {
    name: 'Referrers',
    getDataRange: () => ({ getValues: () => refData }),
    getRange: (r, c, nr, nc) => {
        if (nr !== undefined) {
             logs.push(`[getRange] row:${r} col:${c} numRows:${nr} numCols:${nc}`);
        } else {
             logs.push(`[getRange] row:${r} col:${c}`);
        }
        return mockRange;
    }
};

const prospectsSheet = {
    name: 'Prospects',
    getDataRange: () => ({ getValues: () => proData }),
};

const dashboardSheet = {
    getRange: (a1) => mockRange
};

const configsWorkbook = {
   getSheetByName: () => dashboardSheet
};

global.getReferrersSheet = () => referrersSheet;
global.getProspectsSheet = () => prospectsSheet;
global.getWorkbookByRole = () => configsWorkbook;


// Evaluate the function code securely into the global scope
eval(logServiceCode);

// Run the function
refreshDashboardForClient(mockClientContext);

console.log("=== Execution Logs ===");
console.log(logs.join('\n'));
