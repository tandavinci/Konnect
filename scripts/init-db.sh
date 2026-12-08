#!/bin/sh
# Start infrastructure, then run migrations and seed against the compose Postgres.
# Requires a root .env (copy .env.example) and backend/.env (copy backend/.env.example).
set -e

echo "Starting postgres, redis, minio..."
docker compose up -d --wait postgres redis
docker compose up -d minio minio-init minio-policy

echo "Running database migrations..."
npm run migrate --prefix backend

echo "Seeding database..."
npm run seed --prefix backend

echo "Database initialization complete."

