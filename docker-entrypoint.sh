#!/bin/sh
set -e

echo "Running Prisma migrations..."
(cd migrate && node node_modules/prisma/build/index.js migrate deploy)

echo "Starting server..."
exec node server.js
