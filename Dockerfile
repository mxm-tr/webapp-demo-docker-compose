FROM node:26-alpine AS app

RUN apk upgrade
ENV NODE_ENV=production
ENV LOG_LEVEL=debug
WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY public ./public

USER node
EXPOSE 3000
CMD ["npm", "start"]

FROM postgres:16-alpine AS db