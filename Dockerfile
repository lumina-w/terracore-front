# syntax=docker/dockerfile:1

FROM node:20-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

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

FROM nginx:alpine AS final
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
