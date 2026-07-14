const AWS = require('aws-sdk');
const { v4: uuidv4 } = require('uuid');

const dynamodb = new AWS.DynamoDB.DocumentClient({
  region: 'localhost',
  endpoint: 'http://localhost:8000',
  accessKeyId: 'root',
  secretAccessKey: 'root',
});

const ORG_TABLE = process.env.ORGANIZATIONS_TABLE || 'Organizations';
const USER_TABLE = process.env.USERS_TABLE || 'Users';

async function createOrganization(payload) {
  const { orgId, name, description } = payload;
  if (!orgId || !name) {
    return { statusCode: 400, message: 'orgId and name are required' };
  }

  // Check name uniqueness using GSI
  try {
    const existing = await dynamodb.query({
      TableName: ORG_TABLE,
      IndexName: 'name-index',
      KeyConditionExpression: '#name = :name',
      ExpressionAttributeNames: { '#name': 'name' },
      ExpressionAttributeValues: { ':name': name }
    }).promise();

    if (existing.Count > 0) {
      return { statusCode: 409, message: 'Organization name already exists' };
    }

    const item = { orgId, name, description: description || '', createdAt: new Date().toISOString() };

    await dynamodb.put({
      TableName: ORG_TABLE,
      Item: item,
      ConditionExpression: 'attribute_not_exists(orgId)'
    }).promise();

    return { statusCode: 201, message: 'Organization created', item };
  } catch (err) {
    if (err.code === 'ConditionalCheckFailedException') {
      return { statusCode: 409, message: 'Organization orgId already exists' };
    }
    console.error('createOrganization error', err);
    return { statusCode: 500, message: 'Internal server error' };
  }
}

async function updateOrganization(payload) {
  const { orgId, name, description } = payload;
  if (!orgId) return { statusCode: 400, message: 'orgId is required' };

  try {
    // If name is changing, ensure new name not used by another org
    if (name) {
      const existing = await dynamodb.query({
        TableName: ORG_TABLE,
        IndexName: 'name-index',
        KeyConditionExpression: '#name = :name',
        ExpressionAttributeNames: { '#name': 'name' },
        ExpressionAttributeValues: { ':name': name }
      }).promise();

      if (existing.Count > 0) {
        const other = existing.Items.find(i => i.orgId !== orgId);
        if (other) return { statusCode: 409, message: 'Organization name already in use' };
      }
    }

    const updateExp = [];
    const attrNames = {};
    const attrValues = {};
    if (name) {
      updateExp.push('#name = :name');
      attrNames['#name'] = 'name';
      attrValues[':name'] = name;
    }
    if (typeof description !== 'undefined') {
      updateExp.push('#description = :description');
      attrNames['#description'] = 'description';
      attrValues[':description'] = description;
    }

    if (updateExp.length === 0) {
      return { statusCode: 400, message: 'Nothing to update' };
    }

    const res = await dynamodb.update({
      TableName: ORG_TABLE,
      Key: { orgId },
      UpdateExpression: 'SET ' + updateExp.join(', '),
      ExpressionAttributeNames: attrNames,
      ExpressionAttributeValues: attrValues,
      ReturnValues: 'ALL_NEW'
    }).promise();

    return { statusCode: 200, message: 'Organization updated', item: res.Attributes };
  } catch (err) {
    console.error('updateOrganization error', err);
    return { statusCode: 500, message: 'Internal server error' };
  }
}

async function registerUser(payload) {
  const { userId, name, email, orgId } = payload;
  if (!userId || !name || !email || !orgId) {
    return { statusCode: 400, message: 'userId, name, email and orgId are required' };
  }

  try {
    // Check org exists
    const org = await dynamodb.get({ TableName: ORG_TABLE, Key: { orgId } }).promise();
    if (!org.Item) return { statusCode: 404, message: 'Organization not found' };

    // Check email uniqueness via GSI
    const existing = await dynamodb.query({
      TableName: USER_TABLE,
      IndexName: 'email-index',
      KeyConditionExpression: '#email = :email',
      ExpressionAttributeNames: { '#email': 'email' },
      ExpressionAttributeValues: { ':email': email }
    }).promise();

    if (existing.Count > 0) return { statusCode: 409, message: 'Email already exists' };

    const item = { userId, name, email, orgId, createdAt: new Date().toISOString() };

    await dynamodb.put({
      TableName: USER_TABLE,
      Item: item,
      ConditionExpression: 'attribute_not_exists(userId)'
    }).promise();

    return { statusCode: 201, message: 'User registered', item };
  } catch (err) {
    if (err.code === 'ConditionalCheckFailedException') {
      return { statusCode: 409, message: 'UserId already exists' };
    }
    console.error('registerUser error', err);
    return { statusCode: 500, message: 'Internal server error' };
  }
}

async function updateUser(payload) {
  const { userId, name, email } = payload;
  if (!userId) return { statusCode: 400, message: 'userId is required' };

  try {
    // If email changing, check uniqueness
    if (email) {
      const existing = await dynamodb.query({
        TableName: USER_TABLE,
        IndexName: 'email-index',
        KeyConditionExpression: '#email = :email',
        ExpressionAttributeNames: { '#email': 'email' },
        ExpressionAttributeValues: { ':email': email }
      }).promise();

      const other = existing.Items && existing.Items.find(i => i.userId !== userId);
      if (other) return { statusCode: 409, message: 'Email already in use' };
    }

    const updateExp = [];
    const attrNames = {};
    const attrValues = {};
    if (name) {
      updateExp.push('#name = :name');
      attrNames['#name'] = 'name';
      attrValues[':name'] = name;
    }
    if (email) {
      updateExp.push('#email = :email');
      attrNames['#email'] = 'email';
      attrValues[':email'] = email;
    }

    if (updateExp.length === 0) return { statusCode: 400, message: 'Nothing to update' };

    const res = await dynamodb.update({
      TableName: USER_TABLE,
      Key: { userId },
      UpdateExpression: 'SET ' + updateExp.join(', '),
      ExpressionAttributeNames: attrNames,
      ExpressionAttributeValues: attrValues,
      ReturnValues: 'ALL_NEW'
    }).promise();

    return { statusCode: 200, message: 'User updated', item: res.Attributes };
  } catch (err) {
    console.error('updateUser error', err);
    return { statusCode: 500, message: 'Internal server error' };
  }
}

module.exports.sqsHandler = async (event) => {
  console.log('Received SQS Event:', JSON.stringify(event, null, 2));

  const results = [];

  for (const record of event.Records) {
    let body;
    try {
      body = JSON.parse(record.body);
    } catch (err) {
      console.error('Invalid JSON body:', record.body);
      results.push({ statusCode: 400, message: 'Invalid JSON body' });
      continue;
    }

    const { eventType } = body;
    if (!eventType) {
      results.push({ statusCode: 400, message: 'eventType is required' });
      continue;
    }

    try {
      let res;
      switch (eventType) {
        case 'CreateOrganization':
          res = await createOrganization(body);
          break;
        case 'UpdateOrganization':
          res = await updateOrganization(body);
          break;
        case 'RegisterUser':
          res = await registerUser(body);
          break;
        case 'UpdateUser':
          res = await updateUser(body);
          break;
        default:
          res = { statusCode: 400, message: 'Unsupported eventType' };
      }
      results.push(res);
    } catch (err) {
      console.error('Handler error for record:', err);
      results.push({ statusCode: 500, message: 'Internal server error' });
    }
  }

  return { statusCode: 200, results };
};
