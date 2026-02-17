# ============================================
# Stage 1: Dependencies
# ============================================
FROM node:20-alpine AS deps

# Install build tools for native modules (better-sqlite3, etc.)
RUN apk add --no-cache python3 make g++ gcc libc-dev

WORKDIR /app

# Copy package files for main app
COPY package.json package-lock.json* ./

# Install all dependencies (including devDependencies for build)
RUN npm ci

# Copy web package files and install
COPY web/package.json web/package-lock.json* ./web/
RUN cd web && npm ci

# ============================================
# Stage 2: Builder
# ============================================
FROM node:20-alpine AS builder

WORKDIR /app

# Copy dependencies from deps stage
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/web/node_modules ./web/node_modules

# Copy source files
COPY . .

# Build main application with tsup
RUN npm run build

# Build web frontend
RUN cd web && npm run build

# ============================================
# Stage 3: Production
# ============================================
FROM node:20-alpine AS production

# Install runtime dependencies for native modules
RUN apk add --no-cache python3 make g++ gcc libc-dev

WORKDIR /app

# Copy package files
COPY package.json package-lock.json* ./

# Install production dependencies only
RUN npm ci --only=production

# Rebuild native modules for production (better-sqlite3)
RUN npm rebuild better-sqlite3

# Clean up build tools (keep only runtime essentials)
RUN apk del python3 make g++ gcc libc-dev && \
    rm -rf /root/.npm /root/.cache

# Copy built application
COPY --from=builder /app/dist ./dist

# Copy built web frontend
COPY --from=builder /app/web/dist ./web/dist

# Create directories for data persistence
RUN mkdir -p /app/data /app/workspaces && \
    chown -R node:node /app

# Switch to non-root user
USER node

# Environment variables
ENV NODE_ENV=production
ENV PORT=3000

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:3000/health || exit 1

# Start the application
CMD ["node", "dist/index.js"]
