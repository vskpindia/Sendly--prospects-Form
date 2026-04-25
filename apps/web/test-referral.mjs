async function runTest() {
  console.log("Waiting for dev server to be ready on port 3000...");
  let ready = false;
  for (let i = 0; i < 20; i++) {
    try {
      const res = await fetch("http://localhost:3000/api/health");
      if (res.ok) {
        ready = true;
        break;
      }
    } catch (e) {
      // ignore
    }
    await new Promise(r => setTimeout(r, 1000));
  }

  if (!ready) {
    console.error("Dev server failed to boot on port 3000.");
    process.exit(1);
  }

  console.log("Dev server ready! Running live mode test...");

  // Send a referral payload
  const payload = {
    referralToken: "abc123456789def0",
    challengeToken: "any-string-passes-test-turnstile",
    firstName: "Integration",
    lastName: "Tester",
    email: `tester-${Date.now()}@example.com`,
    phone: "+15559998888",
    propertyAddress: "999 Testing Blvd",
    comments: "This is an automated backend test"
  };

  try {
    const res = await fetch("http://localhost:3000/api/referrals/submit", {
      method: "POST",
      headers: { 
        "Content-Type": "application/json",
        "Origin": "http://localhost:3000"
      },
      body: JSON.stringify(payload)
    });

    const body = await res.json();
    console.log(`\n--- TEST RESULT ---`);
    console.log(`Status Code: ${res.status}`);
    console.log(`Response Payload:\n${JSON.stringify(body, null, 2)}`);

    if (body.status === "Accepted") {
      console.log("\n✅ SUCCESS: The submission was accepted in live mode!");
      console.log("Check your Google Sheets 'Submissions' tab. You should see a new row for 'Integration Tester'.");
    } else {
      console.log("\n❌ FAILED: The submission was NOT accepted.");
    }

  } catch (error) {
    console.error("\n❌ NETWORK ERROR during API call:", error.message);
  }
}

runTest();
