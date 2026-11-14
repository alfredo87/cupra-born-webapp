FROM node:22-alpine
WORKDIR /app
COPY server.mjs ./
COPY public/ ./public/
USER node
ENV LISTEN_HOST=0.0.0.0
EXPOSE 8791
CMD ["node", "server.mjs"]
