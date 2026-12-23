FROM node:22-slim

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .

# Next.js bakes the backend address into the build.
ARG NEXT_PUBLIC_ARGUS_API_BASE_URL=http://127.0.0.1:8000
ENV NEXT_PUBLIC_ARGUS_API_BASE_URL=$NEXT_PUBLIC_ARGUS_API_BASE_URL
RUN npm run build

USER node
EXPOSE 3000
CMD ["npm", "run", "start"]
