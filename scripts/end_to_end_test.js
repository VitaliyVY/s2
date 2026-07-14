const AWS = require('aws-sdk');

const sqs = new AWS.SQS({ region: 'us-east-1', endpoint: 'http://localhost:9324', accessKeyId: 'root', secretAccessKey: 'root', sslEnabled: false });
const dynamo = new AWS.DynamoDB.DocumentClient({ region: 'localhost', endpoint: 'http://localhost:8000', accessKeyId: 'root', secretAccessKey: 'root' });

const queueName = 'my-local-queue';
const ORG_TABLE = process.env.ORGANIZATIONS_TABLE || 'Organizations';
const USER_TABLE = process.env.USERS_TABLE || 'Users';

async function ensureQueue() {
  const res = await sqs.createQueue({ QueueName: queueName }).promise();
  return res.QueueUrl;
}

async function sendMessage(queueUrl, body) {
  return sqs.sendMessage({ QueueUrl: queueUrl, MessageBody: JSON.stringify(body) }).promise();
}

async function waitForItem(table, keyName, keyValue, timeoutMs = 10000, predicate = null) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      if (keyName === 'scan') {
        const res = await dynamo.scan({ TableName: table }).promise();
        if (res.Items && res.Items.length > 0) {
          if (!predicate) return res.Items;
          const filtered = res.Items.filter(predicate);
          if (filtered.length > 0) return filtered;
        }
      } else {
        const res = await dynamo.get({ TableName: table, Key: { [keyName]: keyValue } }).promise();
        if (res.Item) {
          if (!predicate) return res.Item;
          if (predicate(res.Item)) return res.Item;
        }
      }
    } catch (err) {
      // ignore and retry
    }
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error(`Timeout waiting for item in ${table}`);
}

async function run() {
  console.log('Preparing queue and tables...');
  // ensure tables exist
  try {
    require('child_process').execSync('node scripts\\create_orgs_users.js', { stdio: 'inherit' });
  } catch (e) {
    console.warn('Could not run create tables script:', e.message || e);
  }

  const queueUrl = await ensureQueue();
  // purge any existing messages
  try {
    await sqs.purgeQueue({ QueueUrl: queueUrl }).promise();
    console.log('Purged queue');
  } catch (err) {
    // Purge may fail if recently purged, ignore
    console.warn('Purge queue warning:', err.message || err);
  }
  console.log('Queue URL:', queueUrl);

  // 1. Create organization
  const org = { eventType: 'CreateOrganization', orgId: 'org-test-1', name: 'TestOrg', description: 'E2E org' };
  console.log('Sending CreateOrganization');
  await sendMessage(queueUrl, org);

  // 2. Register user
  const user = { eventType: 'RegisterUser', userId: 'user-test-1', name: 'Alice', email: 'alice@test.local', orgId: 'org-test-1' };
  console.log('Sending RegisterUser');
  await sendMessage(queueUrl, user);

  // wait for processing
  console.log('Waiting for organization to appear (name -> TestOrg)...');
  const orgItem = await waitForItem(ORG_TABLE, 'orgId', 'org-test-1', 15000, item => item.name === 'TestOrg');
  console.log('Organization found:', orgItem);

  console.log('Waiting for user to appear (email -> alice@test.local)...');
  // wait until user exists with expected email
  const userItem = await (async () => {
    const start = Date.now();
    while (Date.now() - start < 15000) {
      const all = await dynamo.scan({ TableName: USER_TABLE }).promise();
      const u = all.Items.find(i => i.userId === 'user-test-1' && i.email === 'alice@test.local');
      if (u) return u;
      await new Promise(r => setTimeout(r, 500));
    }
    throw new Error('Timeout waiting for user to appear');
  })();
  console.log('User found:', userItem);

  // 3. Update organization name
  const updateOrg = { eventType: 'UpdateOrganization', orgId: 'org-test-1', name: 'TestOrgRenamed' };
  console.log('Sending UpdateOrganization');
  await sendMessage(queueUrl, updateOrg);

  // 4. Update user email
  const updateUser = { eventType: 'UpdateUser', userId: 'user-test-1', email: 'alice.new@test.local' };
  console.log('Sending UpdateUser');
  await sendMessage(queueUrl, updateUser);

  console.log('Waiting for organization update (name -> TestOrgRenamed)...');
  const orgUpdated = await waitForItem(ORG_TABLE, 'orgId', 'org-test-1', 15000, item => item.name === 'TestOrgRenamed');
  console.log('Organization after update:', orgUpdated);

  console.log('Waiting for user update (email -> alice.new@test.local)...');
  const userAfter = await (async () => {
    const start = Date.now();
    while (Date.now() - start < 15000) {
      const all = await dynamo.scan({ TableName: USER_TABLE }).promise();
      const u = all.Items.find(i => i.userId === 'user-test-1' && i.email === 'alice.new@test.local');
      if (u) return u;
      await new Promise(r => setTimeout(r, 500));
    }
    throw new Error('Timeout waiting for user update');
  })();
  console.log('User after update:', userAfter);

  console.log('E2E test completed successfully');
}

run().catch(err => {
  console.error('E2E test failed:', err);
  process.exitCode = 1;
});
