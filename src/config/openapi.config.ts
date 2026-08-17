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
        tags: ['Health'],
        responses: {
          '200': { description: 'Health status retrieved successfully' },
        },
      },
    },
    '/api/v1/auth/check-mobile': {
      post: {
        summary: 'Check if mobile number is already registered',
        tags: ['Authentication'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { mobile: { type: 'string', example: '01712345678' } },
                required: ['mobile'],
              },
            },
          },
        },
        responses: {
          '200': { description: 'Mobile availability status' },
        },
      },
    },
    '/api/v1/auth/send-otp': {
      post: {
        summary: 'Send 4-digit OTP code (Uses test OTP 1234 during development)',
        tags: ['Authentication'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  mobile: { type: 'string', example: '01712345678' },
                  purpose: { type: 'string', enum: ['register', 'forgot_password'], example: 'register' },
                },
                required: ['mobile'],
              },
            },
          },
        },
        responses: {
          '200': { description: 'OTP sent response' },
        },
      },
    },
    '/api/v1/auth/verify-otp': {
      post: {
        summary: 'Verify 4-digit OTP code',
        tags: ['Authentication'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  mobile: { type: 'string', example: '01712345678' },
                  code: { type: 'string', example: '1234' },
                  purpose: { type: 'string', example: 'register' },
                },
                required: ['mobile', 'code'],
              },
            },
          },
        },
        responses: {
          '200': { description: 'OTP verification status' },
        },
      },
    },
    '/api/v1/auth/register': {
      post: {
        summary: 'Register new student account',
        tags: ['Authentication'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  name: { type: 'string', example: 'Rashedul Haque' },
                  username: { type: 'string', example: '@rasel_mcqbd (optional)' },
                  mobile: { type: 'string', example: '01712345678' },
                  email: { type: 'string', example: 'rashed@gmail.com' },
                  password: { type: 'string', example: '123456' },
                  targetCategoryId: { type: 'string', example: '66bc... (optional)' },
                  batchId: { type: 'string', example: '66bc... (optional)' },
                },
                required: ['name', 'mobile', 'email', 'password'],
              },
            },
          },
        },
        responses: {
          '201': { description: 'User registration successful' },
        },
      },
    },
    '/api/v1/auth/login': {
      post: {
        summary: 'Authenticate User Login (Mobile/Email/Username)',
        tags: ['Authentication'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  mobileOrEmail: { type: 'string', example: '@rasel_mcqbd / 01712345678 / rasel@gmail.com' },
                  password: { type: 'string', example: '123456' },
                },
                required: ['mobileOrEmail', 'password'],
              },
            },
          },
        },
        responses: {
          '200': { description: 'Login successful, returns JWT Access Token & Refresh Token' },
        },
      },
    },
    '/api/v1/users/check-username': {
      get: {
        summary: 'Check real-time username availability',
        tags: ['User Profile & Settings'],
        parameters: [
          { name: 'username', in: 'query', required: true, schema: { type: 'string' }, example: '@rasel_mcqbd' },
        ],
        responses: {
          '200': { description: 'Availability status' },
        },
      },
    },
    '/api/v1/users/{idOrUsername}': {
      get: {
        summary: 'Fetch User Profile by _id or @username (Dual Lookup)',
        tags: ['User Profile & Settings'],
        parameters: [
          { name: 'idOrUsername', in: 'path', required: true, schema: { type: 'string' }, example: '@rasel_mcqbd' },
        ],
        responses: {
          '200': { description: 'User profile fetched' },
        },
      },
    },
    '/api/v1/users/profile': {
      patch: {
        summary: 'Update Authenticated User Profile (Name, Username, Bio, Batch, Avatar)',
        tags: ['User Profile & Settings'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  username: { type: 'string', example: '@rasel_mcqbd' },
                  bio: { type: 'string' },
                  batch: { type: 'string', example: '৪৬তম বিসিএস' },
                  avatarUrl: { type: 'string' },
                  email: { type: 'string' },
                  mobile: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Profile updated' },
        },
      },
    },
    '/api/v1/users/privacy': {
      patch: {
        summary: 'Update Privacy Settings (Private account, Leaderboard, Stats visibility)',
        tags: ['User Profile & Settings'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  isPrivateAccount: { type: 'boolean' },
                  showOnLeaderboard: { type: 'boolean' },
                  showStats: { type: 'boolean' },
                  hideContactInfo: { type: 'boolean' },
                  showFollowList: { type: 'boolean' },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Privacy settings updated' },
        },
      },
    },
    '/api/v1/users/change-password': {
      put: {
        summary: 'Change Account Password',
        tags: ['User Profile & Settings'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  currentPassword: { type: 'string' },
                  newPassword: { type: 'string' },
                },
                required: ['currentPassword', 'newPassword'],
              },
            },
          },
        },
        responses: {
          '200': { description: 'Password changed successfully' },
        },
      },
    },
    '/api/v1/users/{idOrUsername}/follow': {
      post: {
        summary: 'Follow a user by _id or @username',
        tags: ['Social Network & Following'],
        parameters: [
          { name: 'idOrUsername', in: 'path', required: true, schema: { type: 'string' }, example: '@rasel_mcqbd' },
        ],
        responses: {
          '200': { description: 'Followed successfully' },
        },
      },
    },
    '/api/v1/users/{idOrUsername}/unfollow': {
      post: {
        summary: 'Unfollow a user by _id or @username',
        tags: ['Social Network & Following'],
        parameters: [
          { name: 'idOrUsername', in: 'path', required: true, schema: { type: 'string' }, example: '@rasel_mcqbd' },
        ],
        responses: {
          '200': { description: 'Unfollowed successfully' },
        },
      },
    },
    '/api/v1/categories': {
      get: {
        summary: 'Fetch dynamic active Target Categories (Admission, BCS, SSC, etc.)',
        tags: ['Target Categories & Batches'],
        responses: {
          '200': { description: 'Active categories fetched successfully' },
        },
      },
    },
    '/api/v1/categories/{categoryId}/batches': {
      get: {
        summary: 'Fetch dynamic active Batches under a Target Category (HSC 2026, HSC 2025, etc.)',
        tags: ['Target Categories & Batches'],
        parameters: [
          {
            name: 'categoryId',
            in: 'path',
            required: true,
            schema: { type: 'string' },
            example: 'admission',
          },
        ],
        responses: {
          '200': { description: 'Batches list fetched successfully' },
        },
      },
    },
    '/api/v1/admin/categories': {
      post: {
        summary: 'ADMIN: Create new dynamic Target Category',
        tags: ['Admin Dynamic Management'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  name: { type: 'string', example: 'ব্যাংক চাকরি (Bank)' },
                  slug: { type: 'string', example: 'bank' },
                  description: { type: 'string', example: 'ব্যাংক অফিসার নিয়োগ' },
                  icon: { type: 'string', example: 'briefcase-outline' },
                  isPopular: { type: 'boolean', example: true },
                  isLocked: { type: 'boolean', example: false },
                  order: { type: 'number', example: 7 },
                },
                required: ['name', 'slug'],
              },
            },
          },
        },
        responses: {
          '201': { description: 'Category created by Admin' },
        },
      },
    },
    '/api/v1/admin/batches': {
      post: {
        summary: 'ADMIN: Create new dynamic Batch under a Category',
        tags: ['Admin Dynamic Management'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  targetCategoryId: { type: 'string' },
                  batchSlug: { type: 'string', example: 'hsc_2029' },
                  title: { type: 'string', example: 'HSC 2029 (এইচএসসি ২৯)' },
                  year: { type: 'string', example: '2029' },
                  description: { type: 'string' },
                  icon: { type: 'string', example: 'school-outline' },
                },
                required: ['targetCategoryId', 'batchSlug', 'title', 'year'],
              },
            },
          },
        },
        responses: {
          '201': { description: 'Batch created by Admin' },
        },
      },
    },
  },
};
