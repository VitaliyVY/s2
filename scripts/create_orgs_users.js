const AWS = require('aws-sdk');
const dynamo = new AWS.DynamoDB({ region: 'localhost', endpoint: 'http://localhost:8000', accessKeyId: 'root', secretAccessKey: 'root' });

async function createTables() {
  try {
    const existing = await dynamo.listTables().promise();
    if (existing.TableNames.includes('Organizations')) {
      console.log('Organizations table already exists');
    } else {
      console.log('Creating Organizations table');
      await dynamo.createTable({
        TableName: 'Organizations',
        AttributeDefinitions: [
          { AttributeName: 'orgId', AttributeType: 'S' },
          { AttributeName: 'name', AttributeType: 'S' }
        ],
        KeySchema: [ { AttributeName: 'orgId', KeyType: 'HASH' } ],
        BillingMode: 'PAY_PER_REQUEST',
        GlobalSecondaryIndexes: [
          {
            IndexName: 'name-index',
            KeySchema: [ { AttributeName: 'name', KeyType: 'HASH' } ],
            Projection: { ProjectionType: 'ALL' }
          }
        ]
      }).promise();
      await dynamo.waitFor('tableExists', { TableName: 'Organizations' }).promise();
      console.log('Organizations table created');
    }

    if (existing.TableNames.includes('Users')) {
      console.log('Users table already exists');
    } else {
      console.log('Creating Users table');
      await dynamo.createTable({
        TableName: 'Users',
        AttributeDefinitions: [
          { AttributeName: 'userId', AttributeType: 'S' },
          { AttributeName: 'email', AttributeType: 'S' }
        ],
        KeySchema: [ { AttributeName: 'userId', KeyType: 'HASH' } ],
        BillingMode: 'PAY_PER_REQUEST',
        GlobalSecondaryIndexes: [
          {
            IndexName: 'email-index',
            KeySchema: [ { AttributeName: 'email', KeyType: 'HASH' } ],
            Projection: { ProjectionType: 'ALL' }
          }
        ]
      }).promise();
      await dynamo.waitFor('tableExists', { TableName: 'Users' }).promise();
      console.log('Users table created');
    }
  } catch (err) {
    console.error('Error creating tables:', err);
    process.exitCode = 1;
  }
}

createTables();
