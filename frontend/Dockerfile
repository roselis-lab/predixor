# predixor frontend — multi-stage image used by `docker compose up`.
# The dev-mode hot-reload UI lives in docker-compose.dev.yml and bypasses this
# image entirely.

# Build stage
FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

# Vite reads VITE_* at build time, so the API URL is baked into the bundle.
# Override via .env / build arg if your API isn't on localhost:8000.
ARG VITE_API_URL=http://localhost:8000/api/v1
ENV VITE_API_URL=${VITE_API_URL}

RUN npm run build-frontend

# Production stage — serve static files behind nginx.
FROM nginx:alpine

COPY --from=builder /app/dist-pkg /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 5173

CMD ["nginx", "-g", "daemon off;"]
