# MCQ BD Server Backend (`mcqbd-server`)

Production-ready, enterprise-grade, high-concurrency backend architecture for the **MCQ BD** platform built with **Node.js, Express, TypeScript, MongoDB (Mongoose), Redis (ioredis), BullMQ, and Scalar API Reference Documentation**.

---

## 🏗️ Architecture & High Concurrency Design (100,000+ Users)

```
                       👤 100,000+ USERS / CLIENTS
                                    │
                                    ▼
                     🌐 LOAD BALANCER (Render / AWS / Cloudflare)
                                    │
                                    ▼
                     Node.js Cluster / Express App
                                    │
                         ┌──────────┴──────────┐
                         │                     │
                📜 /reference          🚦 REDIS RATE LIMITER
               (Scalar API Docs)           (Middleware)
                                               │
                                        ┌──────┴──────┐
                                        │             │
                                       ✅             ❌
                                        │             │
                                        ▼             ▼
                                    API Logic        HTTP 429
                                        │        (Too Many Requests)
                                 ┌──────┴──────┐
                                 ▼             ▼
                              ⚡ REDIS        💾 MONGODB
                           (Cache/PubSub)  (PoolSize=100 + Indexes)
                                 │
                                 ▼
                              BullMQ Queue
                                 │
                                 ▼
                              Worker Processes
```

---

## 📁 Directory Structure (MVP / Layered MVC Pattern)

```
mcqbd-server/
├── src/
│   ├── config/
│   │   ├── env.config.ts        # Environment variable management
│   │   ├── db.config.ts         # High-concurrency MongoDB pool connection
│   │   ├── redis.config.ts      # ioredis client configuration
│   │   └── openapi.config.ts    # OpenAPI 3.0 spec for Scalar API Reference
│   ├── controllers/
│   │   └── health.controller.ts # Health check HTTP controller
│   ├── middlewares/
│   │   ├── rateLimiter.middleware.ts # Redis rate limiter (HTTP 429 response)
│   │   ├── errorHandler.middleware.ts# Global error handler
│   │   └── notFound.middleware.ts    # 404 handler
│   ├── queues/
│   │   ├── sample.queue.ts      # BullMQ Queue instance
│   │   └── workers/
│   │       └── sample.worker.ts # BullMQ Async Worker processor
│   ├── routes/
│   │   ├── index.ts             # Main router (/api/v1)
│   │   ├── health.routes.ts     # Health check route definitions
│   │   └── docs.routes.ts       # Scalar API Documentation route (/reference)
│   ├── services/
│   │   └── health.service.ts    # Diagnostics & status business logic
│   ├── utils/
│   │   ├── logger.ts            # Pino structured logger
│   │   └── appError.ts          # Operational error handler class
│   ├── app.ts                   # Express app setup & middleware stack
│   └── server.ts                # Entrypoint script with graceful shutdown logic
├── .env
├── .env.example
├── .gitignore
├── package.json
├── tsconfig.json
└── README.md
```

---

## ⚡ Quick Start

### 1. Install Dependencies
```bash
pnpm install
```

### 2. Environment Configuration
Copy `.env.example` to `.env` and fill in your connection details:
```bash
cp .env.example .env
```

### 3. Start Development Server
```bash
pnpm dev
```

### 4. Build for Production
```bash
pnpm build
pnpm start
```

---

## 🌐 API & Documentation Endpoints

- **Root Info:** `GET http://localhost:5000/`
- **Scalar API Reference Docs:** `GET http://localhost:5000/reference`
- **Health Status API:** `GET http://localhost:5000/api/v1/health`

---

## 🛡️ Security & Scalability Features

- **Rate Limiting:** Intercepts high-volume abusive traffic via Redis and returns `HTTP 429 Too Many Requests`.
- **Database Connection Pooling:** MongoDB pool size set to `maxPoolSize: 100` per Node process.
- **Async Workers (BullMQ):** Offloads long-running CPU/IO operations (e.g. calculation of test results, email generation) off the main Express thread.
- **Graceful Shutdown:** Intercepts `SIGTERM` and `SIGINT` signals to flush background tasks and close database connections cleanly.
