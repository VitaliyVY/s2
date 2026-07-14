const AWS = require('aws-sdk');

async function main() {
  // SQS pointing at ElasticMQ
  const sqs = new AWS.SQS({
    region: 'us-east-1',
    endpoint: 'http://localhost:9324',
    accessKeyId: 'root',
    secretAccessKey: 'root',
    sslEnabled: false,
  });

  // DynamoDB Local DocumentClient (matches handler)
  const dynamodb = new AWS.DynamoDB.DocumentClient({
    region: 'localhost',
    endpoint: 'http://localhost:8000',
    accessKeyId: 'root',
    secretAccessKey: 'root',
  });
  const dynamo = new AWS.DynamoDB({
    region: 'localhost',
    endpoint: 'http://localhost:8000',
    accessKeyId: 'root',
    secretAccessKey: 'root',
  });

  const queueName = 'my-local-queue';
  console.log('Creating queue (if not exists)...');
  const createRes = await sqs.createQueue({ QueueName: queueName }).promise();
  const queueUrl = createRes.QueueUrl;
  console.log('Queue URL:', queueUrl);

  const messageBody = JSON.stringify({ userId: 'test-user', text: 'Hello from automated test' });
  console.log('Sending message:', messageBody);
  const sendRes = await sqs.sendMessage({ QueueUrl: queueUrl, MessageBody: messageBody }).promise();
  console.log('SendMessage response:', sendRes);

  console.log('Waiting 2 seconds for the offline SQS processor to invoke lambda...');
  await new Promise((r) => setTimeout(r, 2000));

  console.log('Scanning DynamoDB table for items...');
  const tableName = process.env.DYNAMODB_TABLE || 'MessagesTable';
  // Ensure table exists (create if missing)
  try {
    const tables = await dynamo.listTables().promise();
    if (!tables.TableNames.includes(tableName)) {
      console.log('Creating DynamoDB table:', tableName);
      await dynamo.createTable({
        TableName: tableName,
        AttributeDefinitions: [{ AttributeName: 'id', AttributeType: 'S' }],
        KeySchema: [{ AttributeName: 'id', KeyType: 'HASH' }],
        BillingMode: 'PAY_PER_REQUEST',
      }).promise();
      // wait for table to become active
      console.log('Waiting for table to become ACTIVE...');
      await dynamo.waitFor('tableExists', { TableName: tableName }).promise();
    }
  } catch (err) {
    console.error('Error ensuring table exists:', err);
  }
  try {
    const scanRes = await dynamodb.scan({ TableName: tableName }).promise();
    console.log('Scan result items:', JSON.stringify(scanRes.Items, null, 2));
  } catch (err) {
    console.error('Error scanning DynamoDB:', err);
    process.exitCode = 2;
  }
}

main().catch((err) => {
  console.error('Script error:', err);
  process.exitCode = 1;
});
