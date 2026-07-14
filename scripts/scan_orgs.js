const AWS = require('aws-sdk');
const dynamo = new AWS.DynamoDB.DocumentClient({ region: 'localhost', endpoint: 'http://localhost:8000', accessKeyId: 'root', secretAccessKey: 'root' });
const ORG_TABLE = process.env.ORGANIZATIONS_TABLE || 'Organizations';
const USER_TABLE = process.env.USERS_TABLE || 'Users';

async function scanTable(name) {
  try {
    const res = await dynamo.scan({ TableName: name }).promise();
    console.log(`Table ${name} has ${res.Count} items`);
    console.log(JSON.stringify(res.Items, null, 2));
  } catch (err) {
    console.error(`Error scanning ${name}:`, err.message || err);
  }
}

(async () => {
  await scanTable(ORG_TABLE);
  await scanTable(USER_TABLE);
})();
