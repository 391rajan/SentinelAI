.PHONY: up down build logs ps clean simulate test

up:
	docker compose up -d

down:
	docker compose down

build:
	docker compose build --no-cache

logs:
	docker compose logs -f

logs-ai:
	docker compose logs -f ai-engine

logs-backend:
	docker compose logs -f backend

ps:
	docker compose ps

simulate:
	docker compose --profile simulate up -d simulator

test:
	docker compose exec ai-engine python run_tests.py

shell-backend:
	docker compose exec backend sh

shell-ai:
	docker compose exec ai-engine bash

clean:
	docker compose down -v --rmi local

restart-ai:
	docker compose restart ai-engine

force-retrain:
	curl -X POST http://localhost:8000/model/retrain/force
