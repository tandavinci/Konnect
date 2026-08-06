#!/bin/sh
# Wait for postgres to be ready, then run migrations and seed
set -e

echo "Waiting for backend to be ready..."
sleep 5

echo "Running database migrations..."
docker exec konnect-backend npm run migrate

echo "Seeding database..."
docker exec konnect-backend npm run seed

echo "Database initialization complete!"
