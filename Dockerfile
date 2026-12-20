FROM node:22-slim
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY package*.json ./
RUN npm ci
COPY prisma ./prisma
RUN npx prisma generate
COPY src ./src

# thư mục dữ liệu, được gắn volume nên không mất khi cập nhật
RUN mkdir -p uploads bot-files workspace && chown -R node:node /app
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && node src/server.js"]