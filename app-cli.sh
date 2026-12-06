#!/usr/bin/env bash
#
# Open a shell in the running app container, or run one command in it.
#
# Usage:
#   bash app-cli.sh                          Open a bash shell in the app container
#   bash app-cli.sh yarn migration:run       Run a command in the app container
#   bash app-cli.sh yarn seed
#   bash app-cli.sh yarn test
#
# The containers must already be running (bash start-docker.sh).

set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_FILE="$PROJECT_DIR/compose.yml"
ENV_FILE="$PROJECT_DIR/my-app/.env"
SERVICE="app"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERROR: Env file not found: $ENV_FILE" >&2
  exit 1
fi

# the project name comes from `name:` in compose.yml, so this finds the
# containers started by start-docker.sh
compose() {
  docker compose --env-file "$ENV_FILE" --file "$COMPOSE_FILE" "$@"
}

if [[ -z "$(compose ps --quiet --status running "$SERVICE")" ]]; then
  echo "ERROR: The $SERVICE container is not running. Start it with: bash start-docker.sh" >&2
  exit 1
fi

# no -T when stdin is a terminal, so the shell and colored output work
exec_flags=()
if [[ ! -t 0 ]]; then
  exec_flags+=(-T)
fi

if [[ $# -eq 0 ]]; then
  compose exec ${exec_flags[@]+"${exec_flags[@]}"} "$SERVICE" bash
else
  compose exec ${exec_flags[@]+"${exec_flags[@]}"} "$SERVICE" "$@"
fi
