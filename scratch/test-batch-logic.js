const logs = [];
const mockRefHeaders = { 'Customer ID': 1, 'Referral Count': 2, 'Conversion Count': 3, 'Conversion Rate': 4 };
const mockProHeaders = { 'Submission ID': 1, 'Ref Customer ID': 2, 'Status': 3 };

const refData = [
  ['Customer ID Header', 'Referral Count Header', 'Conversion Count Header', 'Conversion Rate Header'], // 0
  ['CUST-A'], // 1
  ['CUST-B'], // 2
  ['CUST-C']  // 3
];

const proData = [
  ['Submission ID', 'Ref Customer ID', 'Status'], // 0
  ['SUB-1', 'CUST-A', 'Submitted'], // 1
  ['SUB-2', 'CUST-B', 'Won'],       // 2
  ['SUB-3', 'CUST-B', 'Won'],       // 3
  ['SUB-4', 'CUST-C', 'Won'],       // 4
  ['SUB-5', 'CUST-C', 'Submitted']  // 5
];

const totalRows = refData.length - 1;
const batchUpdates = [];

for (let i = 1; i < refData.length; i++) {
  const custId = refData[i][mockRefHeaders['Customer ID'] - 1] || '';
  if (!custId) {
    batchUpdates.push(['', '', '']);
    continue;
  }
  
  const referralSubmissionIds = new Set();
  const conversionSubmissionIds = new Set();
  for (let j = 1; j < proData.length; j++) {
    if (String(proData[j][mockProHeaders['Ref Customer ID'] - 1]) === custId) {
      const submissionId = String(proData[j][mockProHeaders['Submission ID'] - 1] || '');
      if (submissionId) {
        referralSubmissionIds.add(submissionId);
        if (String(proData[j][mockProHeaders['Status'] - 1]) === 'Won') {
          conversionSubmissionIds.add(submissionId);
        }
      }
    }
  }
  const referralCount = referralSubmissionIds.size;
  const conversionCount = conversionSubmissionIds.size;
  const conversionRate = referralCount > 0 ? (conversionCount / referralCount) : 0;
  batchUpdates.push([referralCount, conversionCount, conversionRate]);
}

console.log("=== Batch Array Formed ===");
batchUpdates.forEach((row, i) => {
    console.log(`Cust: ${refData[i+1][0]} | RefCount: ${row[0]} | ConvCount: ${row[1]} | ConvRate: ${row[2]}`);
});
var refCountCol = mockRefHeaders['Referral Count'];
var convCountCol = mockRefHeaders['Conversion Count'];
var convRateCol = mockRefHeaders['Conversion Rate'];
if (batchUpdates.length > 0 && refCountCol && convCountCol && convRateCol && (convCountCol === refCountCol + 1) && (convRateCol === convCountCol + 1)) {
    console.log(`\nSingle Batch Write! calling: referrersSheet.getRange(2, ${refCountCol}, ${batchUpdates.length}, 3).setValues([...])`);
} else {
    console.log(`\nFalling back to individual updates`);
}
