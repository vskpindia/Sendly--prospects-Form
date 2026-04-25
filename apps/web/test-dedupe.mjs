async function runDuplicateTest() {
  const endpoint = "http://localhost:3000/api/referrals/submit";
  const userAgent = "IntegrationTester/1.0";
  
  console.log("Starting deduplication and idempotency test...\n");

  const commonBasePayload = {
    referralToken: "abc123456789def0",
    challengeToken: "any-string-passes-test-turnstile",
    email: "the-same-person@example.com",
    phone: "+15551234567",
    propertyAddress: "999 Testing Blvd"
  };

  // Case 1: First unique submission
  console.log("--- 1. First Submission ---");
  const payload1 = {
    ...commonBasePayload,
    firstName: "First",
    lastName: "Submission",
    comments: "Initial request"
  };
  
  let res1 = await fetch(endpoint, {
    method: "POST",
    headers: { 
      "Content-Type": "application/json",
      "Origin": "http://localhost:3000",
      "User-Agent": userAgent
    },
    body: JSON.stringify(payload1)
  });
  let body1 = await res1.json();
  console.log(`Status Code: ${res1.status}`);
  console.log(`Response Payload:\n${JSON.stringify(body1, null, 2)}`);
  console.log(`Outcome: ${body1.status === "Accepted" && body1.replayed === false ? "✅ Success (New record)" : "❌ Unexpected"}\n`);

  // Case 2: Accidental Double-Click (Idempotency Key Match)
  // Exact same payload and User-Agent -> Same Idempotency Key
  console.log("--- 2. Exact Replay (Accidental Double Click) ---");
  let res2 = await fetch(endpoint, {
    method: "POST",
    headers: { 
      "Content-Type": "application/json",
      "Origin": "http://localhost:3000",
      "User-Agent": userAgent // Same user-agent keeps request fingerprint same
    },
    body: JSON.stringify(payload1) // Exact same payload
  });
  let body2 = await res2.json();
  console.log(`Status Code: ${res2.status}`);
  console.log(`Response Payload:\n${JSON.stringify(body2, null, 2)}`);
  console.log(`Outcome: ${body2.status === "Accepted" && body2.replayed === true ? "✅ Idempotent replay caught" : "❌ Unexpected"}\n`);

  // Case 3: Same Person, Different Content (Duplicate Catch)
  // Change comment -> Different Idempotency Key, but exact same email
  console.log("--- 3. Same Email, New Request (Deduplication Catch) ---");
  const payload3 = {
    ...commonBasePayload,
    firstName: "First",
    lastName: "Submission",
    comments: "Oops, forgot to mention something!"
  };
  let res3 = await fetch(endpoint, {
    method: "POST",
    headers: { 
      "Content-Type": "application/json",
      "Origin": "http://localhost:3000",
      "User-Agent": userAgent
    },
    body: JSON.stringify(payload3)
  });
  let body3 = await res3.json();
  console.log(`Status Code: ${res3.status}`);
  console.log(`Response Payload:\n${JSON.stringify(body3, null, 2)}`);
  console.log(`Outcome: ${body3.status === "Duplicate" ? "✅ Duplicate submission caught" : "❌ Unexpected"}\n`);
}

runDuplicateTest();
