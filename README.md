# Vértice Sistemas

Nueva versión del simulador de infraestructura TI, redes y SysAdmin bajo arquitectura Cliente-Servidor autoritativa.

## Stack
- **Backend:** Spring Boot (Java 21), WebSocket puro (JSON), JPA + PostgreSQL
- **Frontend:** TypeScript, React, Vite, xterm.js
- **Despliegue:** Docker Compose (`vertice-network`, `vertice-frontend`, `vertice-backend`, `vertice-db`)

## Ejecución rápida
```bash
docker compose up --build -d
```
Luego abre `http://localhost` en tu navegador.
