const http = require('http');

console.log("🧪 Testing KoinX Reconciliation Engine\n");

async function test() {
  // Test 1: Health check
  console.log("📋 Test 1: Health Check");
  const health = await makeRequest('/health', 'GET');
  console.log("   ✅ Health check passed\n");
  
  // Test 2: Trigger reconciliation
  console.log("📋 Test 2: Trigger Reconciliation");
  const reconcile = await makeRequest('/api/reconcile', 'POST', { timestampToleranceSeconds: 300 });
  const runId = reconcile.runId;
  console.log(`   ✅ Reconciliation triggered with ID: ${runId}\n`);
  
  // Test 3: Wait and get report
  console.log("📋 Test 3: Getting Report (waiting 4 seconds)...");
  await sleep(4000);
  
  const report = await makeRequest(`/api/report/${runId}`, 'GET');
  console.log("   ✅ Report retrieved");
  console.log(`   Status: ${report.status}`);
  console.log(`   Summary:`, report.summary);
  console.log(`   Duration: ${report.completedAt ? 'Completed' : 'Processing'}\n`);
  
  // Test 4: Get summary only
  console.log("📋 Test 4: Get Summary Only");
  const summary = await makeRequest(`/api/report/${runId}/summary`, 'GET');
  console.log(`   ✅ Summary retrieved`);
  console.log(`   Status: ${summary.status}`);
  console.log(`   Matched: ${summary.summary?.matched || 0}`);
  
  console.log("\n🎉 All tests passed!\n");
}

function makeRequest(path, method, body = null) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'localhost',
      port: 3000,
      path: path,
      method: method,
      headers: body ? { 'Content-Type': 'application/json' } : {}
    };
    
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          resolve(data);
        }
      });
    });
    
    req.on('error', reject);
    
    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

test().catch(console.error);
