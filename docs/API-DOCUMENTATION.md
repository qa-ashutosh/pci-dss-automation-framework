# Mock Payment API Documentation

> Base URL: `http://localhost:3000/api`  
> Authentication: Bearer JWT token (obtained from `/auth/login`)  
> Content-Type: `application/json`

---

## Authentication

All endpoints (except `/auth/login` and `/health`) require a valid JWT Bearer token.

```
Authorization: Bearer <token>
```

Tokens expire after **15 minutes** in SECURE_MODE. After expiry, re-authenticate.

---

## Endpoints

### 1. Auth

#### POST `/api/auth/login`
Authenticate and receive a JWT token.

**Request Body:**
```json
{
  "username": "merchant@pcitest.local",
  "password": "Merchant$ecure#2024"
}
```

**Success Response `200`:**
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "tokenType": "Bearer",
    "expiresIn": 900,
    "issuedAt": 1714000000
  },
  "meta": {
    "requestId": "req_1714000000123",
    "timestamp": "2024-04-25T10:00:00.000Z",
    "version": "1.0"
  }
}
```

**Error Response `401` — Invalid credentials:**
```json
{
  "success": false,
  "error": {
    "code": "INVALID_CREDENTIALS",
    "message": "Invalid username or password"
  }
}
```

**Error Response `423` — Account locked:**
```json
{
  "success": false,
  "error": {
    "code": "ACCOUNT_LOCKED",
    "message": "Account locked due to too many failed attempts"
  }
}
```

**Error Response `400` — Missing fields:**
```json
{
  "success": false,
  "error": {
    "code": "MISSING_CREDENTIALS",
    "message": "Username and password are required"
  }
}
```

---

#### POST `/api/auth/logout`
Invalidate current session and create audit log entry.

**Headers:**
```
x-user-id: usr_merchant_001
```

**Success Response `200`:**
```json
{
  "success": true,
  "data": {
    "message": "Logged out successfully"
  }
}
```

---

### 2. Payments

#### POST `/api/payments`
Initiate a payment transaction.

**Required Role:** `admin` or `merchant`

**Request Body:**
```json
{
  "amount": 99.00,
  "currency": "USD",
  "merchantId": "merchant_001",
  "description": "Product purchase",
  "card": {
    "pan": "4111111111111111",
    "cvv": "123",
    "expiryMonth": "12",
    "expiryYear": "2027",
    "cardholderName": "John Doe",
    "brand": "visa"
  }
}
```

**Success Response `201`:**
```json
{
  "success": true,
  "data": {
    "transactionId": "txn_1714000000_abc123",
    "status": "approved",
    "amount": 99.00,
    "currency": "USD",
    "maskedPan": "**** **** **** 1111",
    "lastFour": "1111",
    "timestamp": "2024-04-25T10:00:00.000Z",
    "merchantId": "merchant_001"
  },
  "meta": {
    "requestId": "req_1714000000456",
    "timestamp": "2024-04-25T10:00:00.000Z",
    "version": "1.0"
  }
}
```

> **PCI Note:** The response never contains `pan`, `fullPan`, `cvv`, `cvc`, or `securityCode`.  
> Only `maskedPan` and `lastFour` are returned.

**Error Response `400` — Missing required fields:**
```json
{
  "success": false,
  "error": {
    "code": "INVALID_PAYLOAD",
    "message": "amount, currency, and card are required"
  }
}
```

**Error Response `401` — Not authenticated:**
```json
{
  "success": false,
  "error": {
    "code": "MISSING_TOKEN",
    "message": "Authorization header required"
  }
}
```

**Error Response `403` — Insufficient role:**
```json
{
  "success": false,
  "error": {
    "code": "INSUFFICIENT_PRIVILEGES",
    "message": "Role 'readonly' is not authorized for this resource"
  }
}
```

---

#### GET `/api/payments`
List all transactions. Returns masked PANs only.

**Required Role:** `admin`, `merchant`, or `readonly`

**Success Response `200`:**
```json
{
  "success": true,
  "data": [
    {
      "transactionId": "txn_1714000000_abc123",
      "status": "approved",
      "amount": 99.00,
      "currency": "USD",
      "maskedPan": "**** **** **** 1111",
      "lastFour": "1111",
      "timestamp": "2024-04-25T10:00:00.000Z",
      "merchantId": "merchant_001"
    }
  ],
  "meta": {
    "requestId": "req_1714000000789",
    "timestamp": "2024-04-25T10:00:00.000Z",
    "version": "1.0",
    "total": 1
  }
}
```

---

#### GET `/api/payments/:transactionId`
Get a single transaction by ID.

**Required Role:** `admin`, `merchant`, or `readonly`

**Success Response `200`:**
```json
{
  "success": true,
  "data": {
    "transactionId": "txn_1714000000_abc123",
    "status": "approved",
    "amount": 99.00,
    "currency": "USD",
    "maskedPan": "**** **** **** 1111",
    "lastFour": "1111",
    "timestamp": "2024-04-25T10:00:00.000Z",
    "merchantId": "merchant_001"
  }
}
```

**Error Response `404`:**
```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Transaction txn_abc not found"
  }
}
```

---

#### DELETE `/api/payments/:transactionId`
Delete a transaction record. **Admin only.**

**Required Role:** `admin`

**Success Response `200`:**
```json
{
  "success": true,
  "data": {
    "message": "Transaction txn_1714000000_abc123 deleted"
  }
}
```

---

### 3. Audit Logs

#### GET `/api/audit-logs`
Retrieve audit trail. Admin only. Supports filtering.

**Required Role:** `admin`

**Query Parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `action` | string | Filter by action type |
| `userId` | string | Filter by user ID |
| `from` | ISO date | Filter from date |
| `to` | ISO date | Filter to date |

**Example:** `GET /api/audit-logs?action=LOGIN&from=2024-04-25T00:00:00Z`

**Success Response `200`:**
```json
{
  "success": true,
  "data": [
    {
      "id": "log_1714000000_x7f2a",
      "timestamp": "2024-04-25T10:00:00.000Z",
      "userId": "usr_merchant_001",
      "action": "LOGIN",
      "resource": "/api/auth/login",
      "ipAddress": "127.0.0.1",
      "userAgent": "jest/29.7.0",
      "outcome": "success",
      "details": {}
    }
  ],
  "meta": {
    "requestId": "req_1714000001000",
    "timestamp": "2024-04-25T10:00:00.000Z",
    "version": "1.0",
    "total": 1
  }
}
```

**Available Action Types:**

| Action | Triggered By |
|--------|-------------|
| `LOGIN` | Successful authentication |
| `LOGOUT` | Logout endpoint |
| `AUTH_FAILED` | Failed login attempt |
| `PAYMENT_INITIATED` | POST /payments |
| `CARD_DATA_ACCESSED` | GET /payments or GET /payments/:id |
| `PERMISSION_DENIED` | Insufficient role access attempt |

---

#### GET `/api/audit-logs/:id`
Get a single audit log entry by ID.

**Required Role:** `admin`

---

#### DELETE `/api/audit-logs/*`
**Always returns `405 Method Not Allowed`**

Per PCI-DSS Req 10.3, audit logs are immutable and cannot be deleted.

```json
{
  "success": false,
  "error": {
    "code": "METHOD_NOT_ALLOWED",
    "message": "Audit logs are immutable and cannot be deleted (PCI-DSS Req 10.3)"
  }
}
```

---

### 4. Health Check

#### GET `/api/health`
Returns server status and operating mode.

**No authentication required.**

**Response `200`:**
```json
{
  "status": "ok",
  "secureMode": true,
  "timestamp": "2024-04-25T10:00:00.000Z",
  "version": "1.0.0"
}
```

---

## Test Users Reference

| Username | Password | Role | Can POST Payment | Can GET Payments | Can GET Audit Logs |
|----------|----------|------|:---:|:---:|:---:|
| `admin@pcitest.local` | `Admin$ecure#2024` | admin | ✅ | ✅ | ✅ |
| `merchant@pcitest.local` | `Merchant$ecure#2024` | merchant | ✅ | ✅ | ❌ |
| `readonly@pcitest.local` | `Readonly$ecure#2024` | readonly | ❌ | ✅ | ❌ |
| `guest@pcitest.local` | `Guest$ecure#2024` | guest | ❌ | ❌ | ❌ |

---

## Test Cards Reference

| Card Number | Brand | CVV | Expiry | Expected Result |
|-------------|-------|-----|--------|----------------|
| `4111 1111 1111 1111` | Visa | `123` | `12/27` | Approved |
| `4242 4242 4242 4242` | Visa | `456` | `08/26` | Approved |
| `5500 0055 5555 5559` | Mastercard | `789` | `03/28` | Approved |
| `4111 1111 1111 1112` | Visa | `123` | `12/27` | Rejected (invalid Luhn) |
| `4111 1111 1111 1111` | Visa | `000` | `01/20` | Rejected (expired) |

> All card numbers are fake test PANs. Never use real card data in test environments.

---

## Error Code Reference

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `MISSING_TOKEN` | 401 | No Authorization header |
| `INVALID_TOKEN` | 401 | JWT invalid, malformed, or tampered |
| `TOKEN_EXPIRED` | 401 | JWT past expiry time |
| `MISSING_CREDENTIALS` | 400 | Username or password missing |
| `INVALID_CREDENTIALS` | 401 | Wrong username/password |
| `ACCOUNT_LOCKED` | 423 | Too many failed login attempts |
| `WEAK_CREDENTIALS` | 401 | Default/vendor credentials rejected |
| `INSUFFICIENT_PRIVILEGES` | 403 | Role does not permit this action |
| `INVALID_PAYLOAD` | 400 | Request body missing required fields |
| `INVALID_CARD` | 400 | Card data incomplete |
| `NOT_FOUND` | 404 | Resource does not exist |
| `METHOD_NOT_ALLOWED` | 405 | HTTP method not permitted on resource |
| `RATE_LIMITED` | 429 | Too many requests to this endpoint |
