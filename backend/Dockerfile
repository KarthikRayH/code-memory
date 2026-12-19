FROM node:22-slim

WORKDIR /app

# Install git + SSL certificates so simple-git can clone GitHub repos
RUN apt-get update \
    && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Copy dependency manifests first so npm ci stays cached when only src/ changes
COPY package*.json ./
RUN npm ci --omit=dev

# Copy application code after installing packages
COPY src ./src

# Give the non-root "node" user permission to write cloned repos into /app/repos
RUN mkdir -p /app/repos && chown -R node:node /app
USER node

EXPOSE 8000

CMD ["node", "src/index.js"]
