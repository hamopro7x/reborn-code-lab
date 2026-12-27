FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --ignore-scripts --package-lock=false && npx playwright install --with-deps chromium
COPY main.mjs browser.mjs payment.mjs selectors.example.json ./
RUN chown -R node:node /app
USER node
ENV NODE_ENV=production
CMD ["node", "main.mjs"]
