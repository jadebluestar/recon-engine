# Crypto (KoinX) Transaction Reconciliation Engine

A production-grade crypto transaction reconciliation engine built with Node.js, MongoDB, Redis, and BullMQ that matches user-reported transactions with exchange-provided transaction data and generates structured reconciliation reports.

This project was developed as part of the **KoinX Backend Internship Assignment** and is designed with scalability, reliability, observability, and production-readiness in mind.

---

# Table of Contents

* Overview
* Problem Statement
* Features
* Architecture
* Tech Stack
* System Design Decisions
* Folder Structure
* Database Design
* Reconciliation Logic
* Matching Strategy
* Data Quality Handling
* Authentication & Authorization
* API Documentation
* Installation
* Environment Variables
* Running the Project
* Running with Docker
* Usage Flow
* Example API Requests
* CSV Report Format
* Monitoring & Observability
* Security Features
* Performance Optimizations
* Edge Cases Handled
* Testing
* Production Deployment
* Tradeoffs & Assumptions
* Future Improvements
* Author

---

# Overview

The reconciliation engine ingests two independent transaction datasets:

* User-imported transaction records
* Exchange-exported transaction records

Because real-world financial datasets are messy, inconsistent, delayed, and often incomplete, the engine performs:

* Data normalization
* Validation
* Tolerance-based matching
* Conflict detection
* Report generation

The system supports asynchronous processing for large reconciliation jobs and exposes a REST API for triggering runs and retrieving reports.

---

# Problem Statement

Crypto transaction exports from users and exchanges frequently differ due to:

* Timestamp mismatches
* Quantity precision differences
* Asset naming inconsistencies
* Opposite transfer perspectives
* Missing or invalid rows
* Duplicate records

This engine attempts to intelligently reconcile those datasets while preserving traceability and auditability.

---

# Features

## Core Features

* CSV ingestion and parsing
* Streaming CSV processing
* MongoDB persistence
* Two-pass reconciliation algorithm
* Configurable tolerances
* Asset alias normalization
* Transaction type mapping
* Detailed reconciliation reports
* CSV report export

---

## Production-Grade Features

* JWT Authentication
* Role-based access control
* BullMQ async processing
* Redis-backed queues
* Graceful shutdown handling
* Structured logging
* Request tracing
* Prometheus metrics
* Rate limiting
* Security middleware
* Health checks
* Configurable environments

---

# Architecture

```text
                        ┌─────────────────┐
                        │     Client      │
                        └────────┬────────┘
                                 │
                                 ▼
                     ┌─────────────────────┐
                     │    Express API      │
                     └────────┬────────────┘
                              │
          ┌───────────────────┼────────────────────┐
          │                   │                    │
          ▼                   ▼                    ▼
  ┌──────────────┐   ┌────────────────┐   ┌────────────────┐
  │ Auth Layer   │   │ Validation     │   │ Rate Limiting  │
  └──────────────┘   └────────────────┘   └────────────────┘
                              │
                              ▼
                    ┌──────────────────┐
                    │ BullMQ Job Queue │
                    └────────┬─────────┘
                             │
                             ▼
                    ┌──────────────────┐
                    │ Reconciliation   │
                    │ Worker Process   │
                    └────────┬─────────┘
                             │
             ┌───────────────┼────────────────┐
             │               │                │
             ▼               ▼                ▼
      ┌────────────┐ ┌────────────┐ ┌──────────────┐
      │ CSV Parser │ │ Validator  │ │ Match Engine │
      └────────────┘ └────────────┘ └──────────────┘
                             │
                             ▼
                     ┌───────────────┐
                     │   MongoDB     │
                     └───────────────┘
```

---

# Tech Stack

| Technology          | Purpose            |
| ------------------- | ------------------ |
| Node.js             | Runtime            |
| Express.js          | API framework      |
| MongoDB             | Persistent storage |
| Mongoose            | ODM                |
| Redis               | Queue backend      |
| BullMQ              | Background jobs    |
| JWT                 | Authentication     |
| Winston             | Logging            |
| Prometheus          | Metrics            |
| CSV Parse/Stringify | CSV processing     |

---

# System Design Decisions

## 1. Async Processing with BullMQ

Reconciliation can become computationally expensive for large datasets.

Instead of blocking HTTP requests:

* API immediately returns a `runId`
* Worker processes reconciliation asynchronously
* Prevents request timeouts
* Scales horizontally

---

## 2. Streaming CSV Parsing

Files are processed using streams instead of loading entirely into memory.

Benefits:

* Handles arbitrarily large files
* Memory efficient
* Better scalability

---

## 3. Two-Pass Matching Algorithm

A multi-stage matching strategy improves both accuracy and performance.

### Pass 1 — Exact Transaction ID Match

Fast O(1) lookup using indexed maps.

### Pass 2 — Proximity-Based Matching

Matches based on:

* Asset
* Type
* Timestamp tolerance
* Quantity tolerance

This balances correctness with flexibility.

---

## 4. Raw + Parsed Data Storage

Every transaction stores:

* Original raw row
* Normalized parsed representation
* Validation errors

This ensures:

* Auditability
* Debugging support
* Historical integrity

---

## 5. Self-Contained Reports

Reports store full reconciliation snapshots rather than dynamic references.

This prevents historical inconsistencies if source data changes later.

---

# Folder Structure

```text
project-root/
│
├── src/
│   ├── api/
│   ├── config/
│   ├── controllers/
│   ├── middlewares/
│   ├── models/
│   ├── queues/
│   ├── services/
│   ├── workers/
│   ├── utils/
│   └── server.js
│
├── scripts/
│   └── seedData.js
│
├── tests/
│   ├── unit/
│   └── integration/
│
├── uploads/
├── logs/
├── .env.example
├── package.json
└── README.md
```

---

# Database Design

## Collections

---

## Users

```js
{
  email,
  password,
  role,
  refreshTokens
}
```

---

## Reconciliation Runs

```js
{
  runId,
  status,
  config,
  startedAt,
  completedAt,
  summary
}
```

---

## Transactions

```js
{
  source,
  raw,
  parsed,
  validationErrors,
  runId
}
```

---

## Reports

```js
{
  runId,
  category,
  reason,
  userTransaction,
  exchangeTransaction
}
```

---

# Reconciliation Logic

## Matching Rules

Transactions are matched using:

| Field     | Logic                      |
| --------- | -------------------------- |
| Asset     | Normalized comparison      |
| Type      | Exact or mapped equivalent |
| Timestamp | Within tolerance           |
| Quantity  | Within tolerance           |

---

# Matching Strategy

## Pass 1 — Exact ID Matching

If:

```text
user.transaction_id === exchange.transaction_id
```

Then transactions are immediately paired.

---

## Pass 2 — Proximity Matching

Remaining unmatched records are evaluated using:

* Asset aliases
* Type equivalence
* Timestamp window
* Quantity deviation

---

## Type Mapping Logic

The engine supports opposite-perspective transfer reconciliation:

| User Side    | Exchange Side |
| ------------ | ------------- |
| TRANSFER_OUT | TRANSFER_IN   |
| TRANSFER_IN  | TRANSFER_OUT  |

---

## Asset Alias Normalization

Supported aliases include:

| Alias    | Normalized |
| -------- | ---------- |
| Bitcoin  | BTC        |
| Ethereum | ETH        |
| Tether   | USDT       |

Asset comparison is case-insensitive.

---

# Data Quality Handling

The engine NEVER silently drops invalid rows.

Instead:

| Issue             | Behavior                    |
| ----------------- | --------------------------- |
| Missing fields    | Flagged with reasons        |
| Invalid timestamp | Stored with error           |
| Negative quantity | Converted to absolute value |
| Invalid type      | Validation error            |
| Unknown asset     | Preserved but flagged       |

Invalid rows:

* Remain stored
* Appear in summaries
* Are excluded from matching

---

# Authentication & Authorization

## JWT Authentication

Authentication uses:

* Access tokens
* Refresh tokens

---

## Roles

| Role    | Permissions              |
| ------- | ------------------------ |
| Admin   | Full access              |
| Analyst | Reconciliation + reports |
| Viewer  | Read-only access         |

---

# API Documentation

---

# Authentication Endpoints

## Register

```http
POST /api/auth/register
```

### Request

```json
{
  "email": "admin@example.com",
  "password": "password123",
  "role": "admin"
}
```

---

## Login

```http
POST /api/auth/login
```

---

## Refresh Token

```http
POST /api/auth/refresh
```

---

## Logout

```http
POST /api/auth/logout
```

---

# Reconciliation Endpoints

## Trigger Reconciliation

```http
POST /api/reconcile
```

### Request

```json
{
  "timestampToleranceSeconds": 300,
  "quantityTolerancePct": 0.01
}
```

### Response

```json
{
  "success": true,
  "data": {
    "runId": "abc123",
    "status": "pending"
  }
}
```

---

## Get Full Report

```http
GET /api/report/:runId
```

Supports:

* JSON response
* CSV export

---

## Get Summary

```http
GET /api/report/:runId/summary
```

---

## Get Unmatched Transactions

```http
GET /api/report/:runId/unmatched
```

---

# Monitoring Endpoints

## Health Check

```http
GET /health
```

---

## Prometheus Metrics

```http
GET /api/metrics
```

---

# Installation

## Prerequisites

* Node.js 18+
* MongoDB 5+
* Redis 6+

---

## Clone Repository

```bash
git clone <repository-url>
cd koinx-reconciliation-engine
```

---

## Install Dependencies

```bash
npm install
```

---

## Configure Environment

```bash
cp .env.example .env
```

Edit `.env` values.

---

# Environment Variables

```env
PORT=3000

MONGODB_URI=mongodb://localhost:27017/koinx_reconciliation

REDIS_HOST=127.0.0.1
REDIS_PORT=6379

JWT_SECRET=super_secret_key

TIMESTAMP_TOLERANCE_SECONDS=300
QUANTITY_TOLERANCE_PCT=0.01

LOG_LEVEL=info

RATE_LIMIT_MAX_REQUESTS=100
```

---

# Running the Project

## Start MongoDB

```bash
docker run -d -p 27017:27017 --name mongodb mongo:6
```

---

## Start Redis

```bash
docker run -d -p 6379:6379 --name redis redis:7-alpine
```

---

## Start API Server

```bash
npm start
```

---

## Start Worker

```bash
npm run worker
```

---

# Development Mode

## API with Auto Reload

```bash
npm run dev
```

---

## Worker with Auto Reload

```bash
npm run worker:dev
```

---

# Usage Flow

## Step 1 — Register User

```bash
curl -X POST http://localhost:3000/api/auth/register \
-H "Content-Type: application/json" \
-d '{"email":"admin@example.com","password":"password123","role":"admin"}'
```

---

## Step 2 — Login

```bash
curl -X POST http://localhost:3000/api/auth/login \
-H "Content-Type: application/json" \
-d '{"email":"admin@example.com","password":"password123"}'
```

---

## Step 3 — Trigger Reconciliation

```bash
curl -X POST http://localhost:3000/api/reconcile \
-H "Authorization: Bearer <token>" \
-H "Content-Type: application/json" \
-d '{"timestampToleranceSeconds":300,"quantityTolerancePct":0.01}'
```

---

## Step 4 — Fetch Report

```bash
curl -X GET http://localhost:3000/api/report/<runId>
```

---

# CSV Report Format

Generated reports contain:

| Column       | Description             |
| ------------ | ----------------------- |
| category     | matched/conflicting/etc |
| reason       | Explanation             |
| user_row     | Original user row       |
| exchange_row | Original exchange row   |

---

# Monitoring & Observability

## Structured Logging

Implemented using Winston.

Includes:

* Request IDs
* Timestamps
* Error stacks
* Job tracing

---

## Metrics

Prometheus metrics include:

* Request count
* Response latency
* Queue statistics
* Reconciliation duration
* Failure counts

---

# Security Features

* JWT authentication
* Refresh token rotation
* Password hashing with bcrypt
* Rate limiting
* Helmet security headers
* Input validation
* Environment-based secrets

---

# Performance Optimizations

## Queue-Based Processing

Prevents blocking HTTP threads.

---

## Streaming File Processing

Avoids memory overload.

---

## Indexed Matching

Uses hash maps for fast ID lookups.

---

## Batched Database Operations

Reduces MongoDB overhead.

---

# Edge Cases Handled

* Duplicate transactions
* Invalid timestamps
* Quantity precision mismatches
* Missing transaction IDs
* Asset aliases
* Transfer direction mismatches
* Corrupted CSV rows
* Partial records
* Negative quantities
* Empty files

---

# Testing

## Run All Tests

```bash
npm test
```

---

## Unit Tests

```bash
npm run test:unit
```

---

## Integration Tests

```bash
npm run test:integration
```

---

# Production Deployment

## Recommended Stack

* Nginx
* PM2
* MongoDB Replica Set
* Redis Sentinel
* Prometheus + Grafana
* ELK Stack

---

## PM2 Setup

```bash
pm2 start src/server.js --name api
pm2 start src/workers/reconciliation.worker.js --name worker
```

---

# Tradeoffs & Assumptions

## Assumptions

* Transaction IDs are globally unique where available
* CSV schemas remain consistent
* Asset aliases are finite and configurable

---

## Tradeoffs

### MongoDB vs PostgreSQL

MongoDB was chosen because:

* Flexible schemas fit messy CSV ingestion
* Easier nested document storage
* Faster iteration during reconciliation report modeling

---

### Async Processing Complexity

BullMQ adds infrastructure complexity but provides:

* Scalability
* Reliability
* Retry handling
* Background processing

---

# Future Improvements

* Multi-exchange support
* WebSocket live progress updates
* ML-assisted fuzzy matching
* Distributed worker scaling
* S3 file storage
* OpenTelemetry tracing
* Dead-letter queues
* Admin dashboard UI
* Retry reconciliation runs
* Audit log explorer

---

# Seed Users

Run:

```bash
node scripts/seedData.js
```

Creates:

| Email                                             | Password   | Role    |
| ------------------------------------------------- | ---------- | ------- |
| [admin@example.com](mailto:admin@example.com)     | admin123   | admin   |
| [analyst@example.com](mailto:analyst@example.com) | analyst123 | analyst |
| [viewer@example.com](mailto:viewer@example.com)   | viewer123  | viewer  |

---

# Why This Architecture?

This solution was intentionally designed as a production-style backend rather than a minimal assignment implementation.

The goal was to demonstrate:

* Backend architecture understanding
* Scalability thinking
* Fault tolerance
* Observability
* Data integrity handling
* Clean system design
* Real-world engineering practices

---

# Author

Developed for the KoinX Backend Internship Assignment.

Built with a focus on production readiness, scalability, and maintainability using modern Node.js backend engineering practices.
