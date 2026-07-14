# Offline SQS to DynamoDB

Serverless Framework project for offline Amazon SQS to DynamoDB testing and development.

## Опис

Цей проект використовує Serverless Framework для локального запуску AWS Lambda, DynamoDB та SQS. Це дозволяє тестувати потокову обробку повідомлень і збереження даних у DynamoDB без підключення до реальних сервісів AWS.

## Структура

- `handler.js` - головний обробник Lambda
- `serverless.yml` - конфігурація Serverless
- `package.json` - залежності та скрипти
- `scripts/` - допоміжні сценарії для тестування та керування
- `.dynamodb/` - локальна інсталяція DynamoDB (не повинна зберігатися в репозиторії в майбутньому)

## Встановлення

```powershell
cd d:\serverless-lab2
npm install
```

## Запуск локально

```powershell
npm run start
```

Це запустить локальний Serverless Offline з підтримкою DynamoDB і SQS.

## Тестування

```powershell
npm run test:e2e
```

## Примітки

- Перевірте, що у вас встановлені `node` та `npm`.
- Рекомендується додати `.dynamodb/` до `.gitignore`, щоб не комітити локальні файли DynamoDB.
