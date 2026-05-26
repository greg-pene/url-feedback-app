FROM node:22-alpine

WORKDIR /app

COPY package.json ./
COPY client/package.json ./client/
COPY server/package.json ./server/
COPY client/ ./client/
COPY server/ ./server/

RUN npm run build

ENV NODE_ENV=production
# Render sets PORT at runtime.
EXPOSE 10000

CMD ["npm", "start"]
