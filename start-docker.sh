#!/usr/bin/env bash
#
# Start, stop or restart the Docker containers of this project only.
#
# Usage:
#   bash start-docker.sh            Build and start the containers (same as "start")
#   bash start-docker.sh start      Build the images, then start the containers
#   bash start-docker.sh restart    Restart if running, otherwise start (no rebuild)
#   bash start-docker.sh stop       Stop the containers
#   bash start-docker.sh status     Show the containers and their health
#   bash start-docker.sh logs       Follow the container logs (Ctrl+C to leave)
#   bash start-docker.sh help       Show this help
#
# "start" and "restart" stay attached to the terminal and show the logs.
# Press Ctrl+C there to stop the containers, or run "stop" from another terminal.

set -euo pipefail

# ---------------------------------------------------------------------------
# Settings
# ---------------------------------------------------------------------------

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_FILE="$PROJECT_DIR/compose.yml"
ENV_FILE="$PROJECT_DIR/my-app/.env"

# ---------------------------------------------------------------------------
# Output helpers
# ---------------------------------------------------------------------------

info()  { echo "==> $*"; }
error() { echo "ERROR: $*" >&2; }

show_help() {
  # Prints the usage block from the top of this file
  sed -n '3,15p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

# ---------------------------------------------------------------------------
# Checks
# ---------------------------------------------------------------------------

check_requirements() {
  if ! command -v docker >/dev/null 2>&1; then
    error "Docker is not installed."
    exit 1
  fi

  if ! docker info >/dev/null 2>&1; then
    error "Docker is not running. Start Docker Desktop and try again."
    exit 1
  fi

  if [[ ! -f "$ENV_FILE" ]]; then
    error "Env file not found: $ENV_FILE"
    exit 1
  fi
}

# ---------------------------------------------------------------------------
# Docker Compose wrapper
# ---------------------------------------------------------------------------

# Every command goes through here, so it only ever touches the containers
# defined in this project's compose.yml.
compose() {
  docker compose --file "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"
}

# True when at least one container of this project is running
is_running() {
  [[ -n "$(compose ps --quiet --status running)" ]]
}

# ---------------------------------------------------------------------------
# Commands
# ---------------------------------------------------------------------------

# Rebuilds the images and refreshes the installed dependencies, so the
# application starts from a fresh state.
# Stays attached to the terminal and shows the logs; Ctrl+C stops the containers.
start_containers() {
  info "Building images and starting containers (Ctrl+C to stop)..."
  compose up --build --renew-anon-volumes
}

# Brings the containers up from the existing images, without rebuilding.
# Stays attached to the terminal and shows the logs; Ctrl+C stops the containers.
start_containers_without_build() {
  info "Starting containers, no rebuild (Ctrl+C to stop)..."
  compose up
}

stop_containers() {
  if ! is_running; then
    info "Nothing to stop: no container of this project is running."
    return
  fi

  info "Stopping containers..."
  compose stop
  info "Stopped."
}

# Never rebuilds: use "start" when the images need to be built again
restart_containers() {
  if is_running; then
    info "Containers are running, restarting them."
    stop_containers
  else
    info "Containers are not running, starting them."
  fi

  start_containers_without_build
}

show_status() {
  compose ps --all
}

follow_logs() {
  compose logs --follow --tail 100
}

# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

main() {
  local command="${1:-start}"

  case "$command" in
    help | -h | --help)
      show_help
      return
      ;;
  esac

  check_requirements

  case "$command" in
    start)   start_containers ;;
    stop)    stop_containers ;;
    restart) restart_containers ;;
    status)  show_status ;;
    logs)    follow_logs ;;
    *)
      error "Unknown command: $command"
      show_help
      exit 1
      ;;
  esac
}

main "$@"
