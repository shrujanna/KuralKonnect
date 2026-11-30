FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
COPY server/package.json ./server/package.json
COPY web/package.json ./web/package.json
RUN npm ci

COPY . .
RUN npm run build

ENV PORT=3000 \
    MEDIA_PORT=3002 \
    DATA_DIR=/data \
    MOCK_PROVIDERS=0

EXPOSE 3000
CMD ["npm", "run", "start", "-w", "server"]
