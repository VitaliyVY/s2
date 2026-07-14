const AWS = require('aws-sdk');
const sqs = new AWS.SQS({ region: 'us-east-1', endpoint: 'http://localhost:9324', accessKeyId: 'root', secretAccessKey: 'root', sslEnabled: false });
const queueName = 'my-local-queue';

async function getQueueUrl() {
  const res = await sqs.getQueueUrl({ QueueName: queueName }).promise();
  return res.QueueUrl;
}

async function peekMessages() {
  try {
    const queueUrl = await getQueueUrl();
    const res = await sqs.receiveMessage({ QueueUrl: queueUrl, MaxNumberOfMessages: 10, WaitTimeSeconds: 1, VisibilityTimeout: 0, AttributeNames: ['All'], MessageAttributeNames: ['All'] }).promise();
    if (!res.Messages) {
      console.log('No messages in queue');
      return;
    }
    console.log(`Found ${res.Messages.length} messages:`);
    for (const m of res.Messages) {
      console.log('MessageId:', m.MessageId, 'Body:', m.Body);
    }
  } catch (err) {
    console.error('Error checking queue:', err.message || err);
  }
}

peekMessages();
