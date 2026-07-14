const AWS = require('aws-sdk');
const child_process = require('child_process');

// Configuration - edit these values for different scenarios
const orgId = process.env.ORG_ID || 'org-1234';
const orgName = process.env.ORG_NAME || 'My Company1234';
const orgDescription = process.env.ORG_DESCRIPTION || 'Managed by scripts/manage.js';

const userId = process.env.USER_ID || 'user-123';
const userName = process.env.USER_NAME || 'John Doe';
const userEmail = process.env.USER_EMAIL || 'john@example.com';

// Optional updates (set to non-empty to run updates)
const updateOrgTo = process.env.UPDATE_ORG_TO || ''; // e.g. 'My Company Renamed'
const updateUserEmailTo = process.env.UPDATE_USER_EMAIL_TO || ''; // e.g. 'john.new@example.com'

const queueName = process.env.QUEUE_NAME || 'my-local-queue';
const ORG_TABLE = process.env.ORGANIZATIONS_TABLE || 'Organizations';
const USER_TABLE = process.env.USERS_TABLE || 'Users';

const sqs = new AWS.SQS({ region: 'us-east-1', endpoint: 'http://localhost:9324', accessKeyId: 'root', secretAccessKey: 'root', sslEnabled: false });
const dynamo = new AWS.DynamoDB.DocumentClient({ region: 'localhost', endpoint: 'http://localhost:8000', accessKeyId: 'root', secretAccessKey: 'root' });

async function ensureTables() {
  try {
    console.log('Ensuring Organizations and Users tables exist (running scripts/create_orgs_users.js)...');
    child_process.execSync('node scripts\\create_orgs_users.js', { stdio: 'inherit' });
  } catch (err) {
    console.warn('Warning: could not create tables via script, continuing. Error:', err.message || err);
  }
}

async function ensureQueue() {
  const res = await sqs.createQueue({ QueueName: queueName }).promise();
  return res.QueueUrl;
}

async function purgeQueue(queueUrl) {
  try {
    await sqs.purgeQueue({ QueueUrl: queueUrl }).promise();
    console.log('Purged queue');
  } catch (err) {
    console.warn('Purge queue warning (may be recently purged):', err.message || err);
  }
}

async function sendMessage(queueUrl, body) {
  const res = await sqs.sendMessage({ QueueUrl: queueUrl, MessageBody: JSON.stringify(body) }).promise();
  return res;
}

async function waitForItem(table, keyName, keyValue, timeoutMs = 15000, predicate = null) {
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
  throw new Error(`Timeout waiting for item in ${table} for key ${keyName}=${keyValue}`);
}

async function run() {
  console.log('manage.js starting');
  console.log(`Org: ${orgId} / ${orgName}  User: ${userId} / ${userEmail}`);

  await ensureTables();

  const queueUrl = await ensureQueue();
  console.log('Queue URL:', queueUrl);

  await purgeQueue(queueUrl);

  // 1) Create organization
  const createOrgEvent = { eventType: 'CreateOrganization', orgId, name: orgName, description: orgDescription };
  console.log('Sending CreateOrganization event...');
  await sendMessage(queueUrl, createOrgEvent);

  // wait for organization to appear
  try {
    const orgItem = await waitForItem(ORG_TABLE, 'orgId', orgId, 15000, item => item.name === orgName);
    console.log('Organization created successfully:', orgItem);
  } catch (err) {
    console.error('Failed waiting for organization creation:', err.message || err);
    process.exitCode = 2;
    return;
  }

  // 2) Register user in that organization
  const registerUserEvent = { eventType: 'RegisterUser', userId, name: userName, email: userEmail, orgId };
  console.log('Sending RegisterUser event...');
  await sendMessage(queueUrl, registerUserEvent);

  // wait for user to appear (scan by userId and email)
  try {
    const userItem = await (async () => {
      const start = Date.now();
      while (Date.now() - start < 15000) {
        const all = await dynamo.scan({ TableName: USER_TABLE }).promise();
        const u = all.Items.find(i => i.userId === userId && i.email === userEmail);
        if (u) return u;
        await new Promise(r => setTimeout(r, 500));
      }
      throw new Error('Timeout waiting for user to appear');
    })();
    console.log('User registered successfully:', userItem);
  } catch (err) {
    console.error('Failed waiting for user registration:', err.message || err);
    process.exitCode = 3;
    return;
  }

  // Optionally perform updates
  if (updateOrgTo) {
    console.log(`Sending UpdateOrganization to change name -> ${updateOrgTo}`);
    await sendMessage(queueUrl, { eventType: 'UpdateOrganization', orgId, name: updateOrgTo });
    try {
      const orgUpdated = await waitForItem(ORG_TABLE, 'orgId', orgId, 15000, item => item.name === updateOrgTo);
      console.log('Organization updated successfully:', orgUpdated);
    } catch (err) {
      console.error('Failed waiting for organization update:', err.message || err);
    }
  }

  if (updateUserEmailTo) {
    console.log(`Sending UpdateUser to change email -> ${updateUserEmailTo}`);
    await sendMessage(queueUrl, { eventType: 'UpdateUser', userId, email: updateUserEmailTo });
    try {
      const userUpdated = await (async () => {
        const start = Date.now();
        while (Date.now() - start < 15000) {
          const all = await dynamo.scan({ TableName: USER_TABLE }).promise();
          const u = all.Items.find(i => i.userId === userId && i.email === updateUserEmailTo);
          if (u) return u;
          await new Promise(r => setTimeout(r, 500));
        }
        throw new Error('Timeout waiting for user email update');
      })();
      console.log('User updated successfully:', userUpdated);
    } catch (err) {
      console.error('Failed waiting for user update:', err.message || err);
    }
  }

  console.log('manage.js finished');
}

run().catch(err => {
  console.error('manage.js error:', err);
  process.exitCode = 1;
});
