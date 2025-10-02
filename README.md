# sBTC Express

> Stripe-like payment gateway for sBTC - simple, reliable, and developer-friendly

**sBTC Express** brings the simplicity of Stripe to Bitcoin payments through sBTC (Stacks Bitcoin). Accept Bitcoin payments as easily as traditional payments with a familiar REST API, hosted checkout pages, and reliable webhooks.

## 🏆 Stacks Builders Competition Entry

**Winning Criteria Focus:**

- ✅ **Simple Integration**: Stripe-like API design for immediate developer familiarity
- ✅ **Smooth UX**: Hosted checkout pages with real-time payment tracking
- ✅ **Reliable sBTC Transactions**: Built on Stacks blockchain with comprehensive monitoring

## 🚀 Quick Start

### 1. Installation & Setup

```bash
# Clone and setup
git clone <your-repo>
cd sbtc-express
npm install

# Setup environment
cp .env.example .env
# Edit .env with your configuration

# Initialize database
npm run db:setup

# Build the application
npm run build
```

### 2. Create a Merchant Account

```bash
npm run create-merchant "your-email@example.com" "Your Business Name"
```

This will output your API key - save it securely!

### 3. Start the Server

```bash
# Development
npm run dev

# Production
npm start
```

Server runs on `http://localhost:3001` by default.

## 📖 API Documentation

### Authentication

All API requests require an API key in the Authorization header:

```bash
Authorization: Bearer sk_test_your_api_key_here
```

### Core Endpoints

#### Create Payment

```http
POST /api/v1/payments
Content-Type: application/json
Authorization: Bearer sk_test_...

{
  "amount": 100000,
  "description": "Digital product purchase",
  "metadata": {
    "order_id": "order_123",
    "customer_id": "cust_456"
  },
  "expires_in": 3600
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "pay_1234567890abcdef",
    "amount": 100000,
    "currency": "sbtc",
    "status": "pending",
    "payment_address": "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM",
    "expires_at": "2024-01-01T12:00:00.000Z",
    "hosted_checkout_url": "https://yourapi.com/checkout/pay_1234567890abcdef",
    "created": 1704110400
  }
}
```

#### Retrieve Payment

```http
GET /api/v1/payments/pay_1234567890abcdef
Authorization: Bearer sk_test_...
```

#### List Payments

```http
GET /api/v1/payments?limit=20&offset=0&status=confirmed
Authorization: Bearer sk_test_...
```

#### Payment Statistics

```http
GET /api/v1/payments/stats?start_date=2024-01-01&end_date=2024-01-31
Authorization: Bearer sk_test_...
```

### Payment Statuses

- `pending` - Waiting for payment
- `detected` - Payment transaction found but not confirmed
- `confirmed` - Payment confirmed on blockchain
- `failed` - Payment expired or transaction failed

## 🔌 Webhooks

Configure webhook URLs to receive real-time payment updates:

### Webhook Events

- `payment.detected` - Payment transaction found
- `payment.confirmed` - Payment confirmed
- `payment.failed` - Payment expired or failed

### Webhook Format

```json
{
  "id": "evt_1234567890",
  "type": "payment.confirmed",
  "data": {
    "payment": {
      "id": "pay_1234567890abcdef",
      "amount": 100000,
      "status": "confirmed",
      "confirmed_at": "2024-01-01T12:05:00.000Z"
    }
  },
  "created": 1704110700
}
```

### Webhook Verification

Verify webhooks using the `X-Webhook-Signature` header:

```javascript
const crypto = require("crypto");

function verifyWebhook(payload, signature, secret) {
  const expectedSignature = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("hex");

  return crypto.timingSafeEqual(
    Buffer.from(signature.replace("sha256=", ""), "hex"),
    Buffer.from(expectedSignature, "hex")
  );
}
```

## 🌐 Hosted Checkout

For simple integration, use hosted checkout pages:

```html
<button
  onclick="window.location.href='https://yourapi.com/checkout/pay_1234567890abcdef'"
>
  Pay with sBTC
</button>
```

Features:

- QR codes for mobile payments
- Real-time status updates
- Mobile-responsive design
- Automatic expiration handling

## 🔧 Configuration

### Environment Variables

```bash
# Server Configuration
NODE_ENV=development
PORT=3001

# Database
DATABASE_PATH=./data/database.sqlite

# sBTC Configuration
STACKS_NETWORK=testnet
STACKS_API_URL=https://api.testnet.hiro.so

# Security (Generate secure random strings)
API_SECRET_KEY=your-secret-key-here
JWT_SECRET=your-jwt-secret-here
WEBHOOK_SECRET=your-webhook-secret-here

# Rate Limiting
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100
```

### Networks

- **Testnet**: Use for development and testing
- **Mainnet**: Production sBTC transactions (when available)

## 🛠 Development

### Project Structure

```
src/
├── controllers/     # API controllers
├── middleware/      # Express middleware
├── models/         # Data models (SQLite)
├── routes/         # API routes
├── services/       # Business logic
├── types/          # TypeScript types
├── utils/          # Utilities
└── server.ts       # Main server file
```

### Key Components

- **PaymentController**: REST API endpoints
- **SbtcService**: Stacks blockchain integration
- **PaymentMonitoringService**: Background payment processing
- **WebhookService**: Webhook delivery and retry logic

### Development Commands

```bash
npm run dev          # Start development server
npm run build        # Build TypeScript
npm run db:setup     # Initialize database
npm run create-merchant # Create test merchant
```

## 🚦 Testing

### Comprehensive Test Suite

sBTC Express includes a complete test suite that validates all functionality:

```bash
# Run all tests (requires server to be running)
npm test

# Or use the test runner script
./run-tests.sh

# Run comprehensive tests directly
node comprehensive-test.js
```

**Test Coverage:**

- ✅ **Authentication**: Registration, login, JWT tokens, API keys
- ✅ **Payment Endpoints**: Create, list, get payments with real sBTC testnet
- ✅ **Payment Links**: Create hosted checkout pages
- ✅ **Webhook Endpoints**: Create and manage webhook subscriptions
- ✅ **Security Features**: SQL injection, XSS protection, rate limiting
- ✅ **Edge Cases**: Invalid data, error handling, concurrency
- ✅ **API Validation**: Request/response formats, status codes

**Current Status: 97.7% success rate (42/43 tests passing)**

### Manual Testing

1. Create a merchant:

```bash
npm run create-merchant "test@example.com" "Test Merchant"
```

2. Create a payment:

```bash
curl -X POST http://localhost:3001/api/v1/payments \
  -H "Authorization: Bearer your_api_key" \
  -H "Content-Type: application/json" \
  -d '{"amount": 100000, "description": "Test payment"}'
```

3. Visit the checkout URL and simulate payment

### Integration Testing

Use the testnet for safe testing:

- Testnet sBTC tokens can be obtained from faucets
- All transactions are on testnet - no real Bitcoin at risk
- Full payment flow testing without mainnet costs

## 🔐 Security

### Best Practices

- Store API keys securely (environment variables, secrets management)
- Use HTTPS in production
- Implement webhook signature verification
- Rate limiting is enabled by default
- SQL injection protection via parameterized queries
- Input validation and sanitization

### Production Deployment

1. Set strong secrets in production environment
2. Configure proper CORS origins
3. Use a production database (PostgreSQL recommended for scale)
4. Enable proper logging and monitoring
5. Set up SSL certificates

## 📊 Monitoring

### Health Checks

- `GET /api/health` - System health
- `GET /api/v1` - API information

### Logging

- Request/response logging via Morgan
- Error logging with stack traces (development)
- Webhook delivery logs in database

### Background Services

- Payment monitoring runs every 30 seconds
- Automatic webhook retries for failed deliveries
- Expired payment cleanup

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## 📄 License

MIT License - see LICENSE file for details

## 🆘 Support

- GitHub Issues: Report bugs and request features
- Documentation: Check this README and code comments
- Community: Stacks Discord #sBTC channel

---

**Built for the Stacks Builders Competition** 🏆

_Making sBTC payments as simple as Stripe makes traditional payments._
