# sBTC Express SDK

A TypeScript/JavaScript SDK for easy integration with sBTC Express payment gateway.

## Installation

```bash
npm install sbtc-express-sdk
```

## Quick Start

```typescript
import { SbtcExpress } from "sbtc-express-sdk";

// Initialize client
const sbtc = new SbtcExpress({
  apiKey: "sk_test_your_api_key_here",
  baseUrl: "https://your-sbtc-express-instance.com/api/v1", // Optional, defaults to localhost:3001
});

// Create a payment
const payment = await sbtc.createPayment({
  amount: 1000000, // 0.01 sBTC (in satoshis)
  currency: "sbtc",
  description: "Coffee purchase",
  metadata: {
    order_id: "order_123",
    customer_email: "customer@example.com",
  },
});

console.log("Payment created:", payment.id);
console.log("Checkout URL:", payment.hosted_checkout_url);
```

## API Reference

### SbtcExpress Constructor

```typescript
const sbtc = new SbtcExpress({
  apiKey: string;          // Your API key (required)
  baseUrl?: string;        // API base URL (optional)
  timeout?: number;        // Request timeout in ms (default: 30000)
});
```

### Methods

#### createPayment(params)

Create a new payment.

```typescript
const payment = await sbtc.createPayment({
  amount: 1000000, // Amount in satoshis
  currency: "sbtc", // Always 'sbtc'
  description: "Order #123", // Optional description
  metadata: {
    // Optional metadata
    customer_id: "cust_123",
    order_id: "order_123",
  },
  webhookUrl: "https://yoursite.com/webhook", // Optional webhook URL
});
```

#### getPayment(paymentId)

Retrieve a payment by ID.

```typescript
const payment = await sbtc.getPayment("pay_abc123");
console.log("Status:", payment.status);
```

#### listPayments(params?)

List payments with optional pagination and filters.

```typescript
const payments = await sbtc.listPayments({
  limit: 10, // Optional: number of payments to return
  starting_after: "pay_xyz", // Optional: pagination cursor
  status: "confirmed", // Optional: filter by status
});

console.log("Payments:", payments.data);
console.log("Has more:", payments.has_more);
```

#### getPaymentStats()

Get payment statistics.

```typescript
const stats = await sbtc.getPaymentStats();
console.log("Total payments:", stats.totalPayments);
console.log("Successful payments:", stats.successfulPayments);
```


## Payment Statuses

- `pending` - Payment created, waiting for sBTC transfer
- `detected` - sBTC transfer detected on blockchain
- `confirmed` - Transfer has required confirmations
- `failed` - Payment failed or was rejected
- `expired` - Payment expired before completion

## Webhook Integration

### Validating Webhook Signatures

```typescript
import { createHmac } from "crypto";

function verifyWebhookSignature(payload: string, signature: string, secret: string) {
  const expectedSignature = createHmac("sha256", secret)
    .update(payload)
    .digest("hex");
  return expectedSignature === signature;
}
```

### Webhook Event Types

- `payment.created` - Payment was created
- `payment.detected` - sBTC transfer detected
- `payment.confirmed` - Payment confirmed
- `payment.failed` - Payment failed
- `payment.expired` - Payment expired

## Error Handling

The SDK throws `SbtcExpressError` for API errors:

```typescript
import { SbtcExpress, SbtcExpressError } from "sbtc-express-sdk";

try {
  const payment = await sbtc.createPayment({
    amount: 1000000,
    currency: "sbtc",
  });
} catch (error) {
  if (error instanceof SbtcExpressError) {
    console.error("API Error:", error.code);
    console.error("Message:", error.message);
    console.error("Should retry:", error.retry);
  } else {
    console.error("Network Error:", error.message);
  }
}
```

## Complete Examples

### E-commerce Integration

```typescript
import { SbtcExpress } from "sbtc-express-sdk";

const sbtc = new SbtcExpress({
  apiKey: process.env.SBTC_API_KEY!,
  baseUrl: process.env.SBTC_BASE_URL,
});

// Create checkout session
async function createCheckoutSession(orderData: {
  amount: number;
  orderId: string;
  customerEmail: string;
}) {
  const { payment, checkoutUrl } = await sbtc.createCheckout({
    amount: orderData.amount,
    currency: "sbtc",
    description: `Order ${orderData.orderId}`,
    metadata: {
      order_id: orderData.orderId,
      customer_email: orderData.customerEmail,
    },
    webhookUrl: `${process.env.BASE_URL}/webhook/sbtc`,
  });

  return {
    sessionId: payment.id,
    checkoutUrl: checkoutUrl,
  };
}

// Handle successful payment
async function handlePaymentSuccess(paymentId: string) {
  const payment = await sbtc.getPayment(paymentId);

  if (payment.status === "confirmed") {
    // Fulfill order
    await fulfillOrder(payment.metadata.order_id);

    // Send confirmation email
    await sendConfirmationEmail(
      payment.metadata.customer_email,
      payment.metadata.order_id
    );
  }
}
```

### Subscription Service

```typescript
// Monthly subscription payment
async function createSubscriptionPayment(customerId: string) {
  const payment = await sbtc.createPayment({
    amount: 1000000, // 0.01 sBTC per month
    currency: "sbtc",
    description: "Monthly Premium Subscription",
    metadata: {
      customer_id: customerId,
      subscription_type: "premium",
      billing_period: "monthly",
    },
  });

  // Store payment ID for tracking
  await database.subscriptions.update(customerId, {
    current_payment_id: payment.id,
    payment_due_date: payment.expires_at,
  });

  return payment.hosted_checkout_url;
}
```

### Point of Sale Integration

```typescript
// POS terminal integration
class SbtcPointOfSale {
  private sbtc: SbtcExpress;

  constructor(apiKey: string) {
    this.sbtc = new SbtcExpress({ apiKey });
  }

  async processPayment(amount: number, description: string) {
    // Create payment
    const payment = await this.sbtc.createPayment({
      amount,
      currency: "sbtc",
      description,
    });

    // Display QR code to customer
    this.displayQRCode(payment.payment_address, amount);

  // You can poll for payment status using getPayment
  // Example:
  // const confirmedPayment = await this.sbtc.getPayment(payment.id);
  // if (confirmedPayment.status === "confirmed") {
  //   this.printReceipt(confirmedPayment);
  // }
  }
}
```

## Environment Variables

```bash
# .env file
SBTC_API_KEY=sk_test_your_api_key_here
SBTC_BASE_URL=https://your-sbtc-express-instance.com/api/v1
SBTC_WEBHOOK_SECRET=your_webhook_secret_here
```

## Testing

Use testnet for development:

```typescript
const sbtc = new SbtcExpress({
  apiKey: "sk_test_" + process.env.SBTC_TEST_API_KEY,
  baseUrl: "https://testnet.sbtc-express.com/api/v1",
});

// Test payment with small amount
const testPayment = await sbtc.createPayment({
  amount: 100000, // 0.001 sBTC
  currency: "sbtc",
  description: "Test payment",
});
```

For more examples and advanced usage, visit our [GitHub repository](https://github.com/your-org/sbtc-express).
