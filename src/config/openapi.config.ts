export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'MCQ BD Server API Reference',
    version: '1.0.0',
    description:
      'Production-grade, highly scalable REST API backend for the MCQ BD platform. Designed to support 100,000+ concurrent users with Node.js, Express, MongoDB, Redis, and BullMQ.',
    contact: {
      name: 'MCQ BD Engineering Team',
      url: 'https://mcqbd.com',
    },
  },
  servers: [
    {
      url: 'http://localhost:5000',
      description: 'Local Development Server',
    },
    {
      url: 'https://api.mcqbd.com',
      description: 'Production Server',
    },
  ],
  paths: {
    '/api/v1/health': {
      get: {
        summary: 'Server & Service Health Status Check',
        description:
          'Returns real-time status of the Express server, MongoDB connection pool, Redis ping, system memory usage, and process uptime.',
        tags: ['Health'],
        responses: {
          '200': {
            description: 'Health status retrieved successfully',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                    message: { type: 'string', example: 'MCQ BD Server is fully operational' },
                    timestamp: { type: 'string', example: '2026-08-17T01:30:00.000Z' },
                    data: {
                      type: 'object',
                      properties: {
                        status: { type: 'string', example: 'OK' },
                        uptime: { type: 'number', example: 125.4 },
                        environment: { type: 'string', example: 'development' },
                        services: {
                          type: 'object',
                          properties: {
                            database: {
                              type: 'object',
                              properties: {
                                status: { type: 'string', example: 'connected' },
                                stateCode: { type: 'number', example: 1 },
                              },
                            },
                            redis: {
                              type: 'object',
                              properties: {
                                status: { type: 'string', example: 'connected' },
                                ping: { type: 'string', example: 'PONG' },
                              },
                            },
                          },
                        },
                        system: {
                          type: 'object',
                          properties: {
                            nodeVersion: { type: 'string', example: 'v22.22.2' },
                            memoryUsage: {
                              type: 'object',
                              properties: {
                                rss: { type: 'string', example: '45.2 MB' },
                                heapUsed: { type: 'string', example: '22.1 MB' },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          '429': {
            description: 'Too Many Requests - Rate Limit Exceeded',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: false },
                    message: { type: 'string', example: 'Too many requests from this IP, please try again after 15 minutes.' },
                    statusCode: { type: 'number', example: 429 },
                  },
                },
              },
            },
          },
          '500': {
            description: 'Internal Server Error',
          },
        },
      },
    },
  },
};
