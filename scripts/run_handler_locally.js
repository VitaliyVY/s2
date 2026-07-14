const handler = require('../handler');

async function run() {
  // Test CreateOrganization
  const createEvent = {
    Records: [
      { body: JSON.stringify({ eventType: 'CreateOrganization', orgId: 'local-org-1', name: 'LocalOrg', description: 'created locally' }) }
    ]
  };

  console.log('Invoking CreateOrganization...');
  const res1 = await handler.sqsHandler(createEvent);
  console.log('CreateOrganization result:', res1);

  // Test RegisterUser
  const registerEvent = {
    Records: [
      { body: JSON.stringify({ eventType: 'RegisterUser', userId: 'local-user-1', name: 'Bob', email: 'bob@local', orgId: 'local-org-1' }) }
    ]
  };
  console.log('Invoking RegisterUser...');
  const res2 = await handler.sqsHandler(registerEvent);
  console.log('RegisterUser result:', res2);
}

run().catch(err => {
  console.error('Error invoking handler locally:', err);
});
