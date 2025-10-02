# sBTC Express Endpoints Reference

Quick reference for all API endpoints. For detailed documentation, see [API_REFERENCE.md](./API_REFERENCE.md).

## Base URL
`http://localhost:3001/api`

## Health & Info
- `GET /health` - Server health check
- `GET /v1` - API information

## Authentication
- `POST /v1/auth/register` - Register merchant
- `POST /v1/auth/login` - Login merchant  
- `POST /v1/auth/refresh` - Refresh JWT token
- `GET /v1/auth/profile` - Get merchant profile (JWT)
- `POST /v1/auth/api-keys` - Generate API key (JWT)
- `GET /v1/auth/api-keys` - List API keys (JWT)
- `DELETE /v1/auth/api-keys/:keyId` - Deactivate API key (JWT)

## Dashboard
- `GET /v1/dashboard/overview` - Dashboard overview (JWT)
- `GET /v1/dashboard/recent-payments` - Recent payments (JWT)

## Payments
- `POST /v1/payments` - Create payment (API Key | JWT)
- `GET /v1/payments` - List payments (API Key | JWT)
- `GET /v1/payments/:id` - Get payment (API Key | JWT)  
- `GET /v1/payments/stats` - Payment statistics (API Key | JWT)

## Payment Links
- `POST /v1/payment-links` - Create payment link (API Key | JWT)
- `GET /v1/payment-links` - List payment links (API Key | JWT)
- `GET /v1/payment-links/:id` - Get payment link (API Key | JWT)
- `PUT /v1/payment-links/:id` - Update payment link (API Key | JWT)
- `PATCH /v1/payment-links/:id` - Partial update payment link (API Key | JWT)
- `DELETE /v1/payment-links/:id` - Delete payment link (API Key | JWT)

## Webhooks
- `POST /v1/webhook-endpoints` - Create webhook endpoint (API Key | JWT)
- `GET /v1/webhook-endpoints` - List webhook endpoints (API Key | JWT)
- `GET /v1/webhook-endpoints/:id` - Get webhook endpoint (API Key | JWT)
- `PUT /v1/webhook-endpoints/:id` - Update webhook endpoint (API Key | JWT)
- `DELETE /v1/webhook-endpoints/:id` - Delete webhook endpoint (API Key | JWT)
- `POST /v1/webhook-endpoints/:id/test` - Test webhook endpoint (API Key | JWT)
- `POST /v1/webhook-endpoints/:id/roll-secret` - Roll webhook secret (API Key | JWT)
- `GET /v1/webhook-endpoints/:id/deliveries` - Get webhook deliveries (API Key | JWT)

## Settings

### Account Settings
- `GET /v1/settings/account` - Get account settings (JWT)
- `PUT /v1/settings/account` - Update account settings (JWT)

### Security Settings  
- `GET /v1/settings/security` - Get security settings (JWT)
- `PUT /v1/settings/security` - Update security settings (JWT)

### Payment Settings
- `GET /v1/settings/payments` - Get payment settings (JWT)
- `PUT /v1/settings/payments` - Update payment settings (JWT)

### Notification Settings
- `GET /v1/settings/notifications` - Get notification settings (JWT)
- `PUT /v1/settings/notifications` - Update notification settings (JWT)

### API Key Management (via Settings)
- `GET /v1/settings/api-keys` - Get API keys (JWT)
- `POST /v1/settings/api-keys` - Create API key (JWT)
- `PUT /v1/settings/api-keys/:keyId` - Update API key (JWT)
- `DELETE /v1/settings/api-keys/:keyId` - Delete API key (JWT)

### Security Audit Logs
- `GET /v1/settings/security/logs` - Get security logs (JWT)

## Public Endpoints
- `GET /checkout/:paymentId` - Public checkout page (No Auth)
- `GET /pay/:linkId` - Public payment link page (No Auth)

## Authentication Types
- **API Key**: `Authorization: Bearer sk_test_...` (SDK/Backend)
- **JWT**: `Authorization: Bearer eyJhbGciOiJIUzI1NiIs...` (Dashboard/Frontend)
- **Either**: Endpoint accepts both authentication methods
- **None**: Public endpoint, no authentication required

## Status Codes
- `200` - Success
- `201` - Created
- `400` - Bad Request / Validation Error
- `401` - Unauthorized / Authentication Error
- `403` - Forbidden / Insufficient Permissions
- `404` - Not Found
- `409` - Conflict (e.g., duplicate resource)
- `429` - Rate Limit Exceeded
- `500` - Internal Server Error

## Rate Limits
- Authentication: 10 req/min
- Payments: 100 req/min
- Payment Links: 50 req/min
- Webhooks: 50 req/min
- Settings: 30 req/min
- Dashboard: 60 req/min

---

**Total Endpoints:** 40  
**Authentication Methods:** 2 (API Key, JWT)  
**Last Updated:** August 28, 2025
