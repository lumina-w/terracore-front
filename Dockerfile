# syntax=docker/dockerfile:1
# Container dependencies standard: dependencies install only here, from
# package-lock.json, on digest-pinned bases. A source change reuses the
# npm ci layer; only a lockfile change reinstalls.

FROM node:20-alpine@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293 AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

COPY . .

ARG VITE_API_URL
ARG VITE_GOOGLE_OAUTH_CLIENT_ID
ARG VITE_WOMPI_PUBLIC_KEY
ARG VITE_WOMPI_BASE_URL
ENV VITE_API_URL=$VITE_API_URL \
    VITE_GOOGLE_OAUTH_CLIENT_ID=$VITE_GOOGLE_OAUTH_CLIENT_ID \
    VITE_WOMPI_PUBLIC_KEY=$VITE_WOMPI_PUBLIC_KEY \
    VITE_WOMPI_BASE_URL=$VITE_WOMPI_BASE_URL

RUN npm run build

FROM nginx:alpine@sha256:7fc0fb4af7bf006aeb31aea88069976060f8f0a0a86b667126742cc17f4e31ae AS final
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
