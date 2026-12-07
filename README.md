# ManutVeículos - Sistema de Controle de Manutenção de Veículos

Projeto Prático em Engenharia de Software (UNIFAN, prof. Cláudio) - equipe **Sprint Breakers**.

Sistema web para registrar, acompanhar e planejar as manutenções de veículos: cadastro de veículos,
histórico com comprovantes, lembretes por data ou quilometragem e relatório de gastos.
Tem **frontend**, **backend (API REST)** e **banco de dados relacional (SQLite)**.

## Tecnologias

| Camada | Tecnologia |
|---|---|
| Frontend | HTML, CSS e JavaScript puro (sem frameworks), servido pelo próprio backend |
| Backend | Node.js 20+ com Express (API REST em `/api`) |
| Banco de dados | SQLite (arquivo `backend/data/manutencao.db`), acessado com `better-sqlite3` |
| Autenticação | JWT (7 dias) e senhas com bcrypt |
| Upload | Multer (comprovantes em PDF, PNG ou JPG, até 5 MB) |
| Testes | `node:test` (executor nativo do Node), 26 testes |

## Como executar

**No Windows:** instale o [Node.js 20 ou superior](https://nodejs.org) e dê dois cliques em **`INICIAR.bat`**.
Ele instala as dependências, cria os dados de demonstração na primeira vez, abre o navegador e inicia o servidor.

**Pelo terminal:**
```
cd backend
npm install
npm run seed      # opcional: cria dados de demonstração
npm start
```
Abra **http://localhost:3000**.

**Login de demonstração:** `demo@manutveiculos.com` / senha `demo123`
(ou crie sua própria conta na aba "Criar conta").

Não é preciso instalar nenhum servidor de banco de dados: o SQLite é criado automaticamente.

## Funcionalidades

| Requisito | Onde no sistema |
|---|---|
| RF01 Cadastro e login | Tela inicial |
| RF02, RF03 Veículos (cadastrar, editar, excluir) | Veículos |
| RF09 Atualizar quilometragem | Veículos e Painel |
| RF04, RF05 Registrar, editar e excluir manutenções | Manutenções |
| RF06 Tipos de manutenção | Tipos de manutenção (5 padrão + os seus) |
| RF07 Programar manutenções por data ou km | Programação |
| RF08 Lembretes de manutenções próximas ou vencidas | Painel e Programação |
| RF10 Histórico com filtros | Manutenções (veículo, tipo e período) |
| RF11 Relatório de gastos | Relatório de gastos (por veículo, tipo e mês) |
| RF12 Comprovantes | Editar manutenção (anexar, baixar e remover) |

Regras de negócio:
- Os dados de cada usuário são isolados: ninguém acessa veículos, manutenções ou arquivos de outro usuário (RNF03).
- Ao registrar uma manutenção, a quilometragem do veículo é atualizada se for maior e a programação pendente do
  mesmo tipo é concluída.
- Lembrete **vencido**: a data passou ou a quilometragem foi atingida. **Próximo**: faltam até 30 dias ou 1.000 km.
- A quilometragem do veículo nunca diminui.
- Ao excluir um veículo, o histórico, as programações e os arquivos dele são apagados.

## Modelo de dados

```
users 1 ──< vehicles 1 ──< maintenances 1 ──< attachments
                 │                ▲
                 └──< schedules   │
                          │       │
          maintenance_types ──────┘   (user_id NULL = tipo padrão do sistema)
```

| Tabela | Principais colunas |
|---|---|
| `users` | id, name, email (único), password_hash |
| `vehicles` | id, user_id, brand, model, year, plate (única por usuário), mileage |
| `maintenance_types` | id, user_id (nulo = padrão), name, description, interval_km, interval_months |
| `maintenances` | id, vehicle_id, type_id, date, mileage, cost, workshop, notes |
| `attachments` | id, maintenance_id, original_name, stored_name, mime_type, size |
| `schedules` | id, vehicle_id, type_id, due_date, due_mileage, status (PENDENTE ou CONCLUIDA) |

O esquema completo, com chaves estrangeiras, `CHECK` e índices, está em `backend/db/schema.sql`.

## API REST

Todas as rotas, exceto `/api/auth/*` e `/api/health`, exigem o cabeçalho `Authorization: Bearer <token>`.

| Método e rota | Descrição |
|---|---|
| `POST /api/auth/register`, `POST /api/auth/login` | Cadastro e login (devolvem o token) |
| `GET/POST /api/vehicles`, `GET/PUT/DELETE /api/vehicles/:id`, `PATCH /api/vehicles/:id/mileage` | Veículos |
| `GET/POST /api/types`, `DELETE /api/types/:id` | Tipos de manutenção |
| `GET/POST /api/maintenances`, `GET/PUT/DELETE /api/maintenances/:id` | Manutenções (filtros `vehicleId`, `typeId`, `from`, `to`) |
| `POST /api/maintenances/:id/attachments`, `GET/DELETE /api/maintenances/:id/attachments/:attId` | Comprovantes |
| `GET/POST /api/schedules`, `DELETE /api/schedules/:id` | Programações |
| `GET /api/reminders` | Lembretes vencidos e próximos |
| `GET /api/dashboard` | Resumo do painel |
| `GET /api/reports/expenses` | Relatório de gastos (`from`, `to`) |

## Estrutura do projeto

```
backend/
  db/schema.sql        esquema do banco de dados
  src/                 db.js, config.js, auth.js, vehicles.js, types.js, maintenances.js,
                       insights.js (programação, lembretes, painel e relatório), app.js, server.js, seed.js
  test/                testes automatizados
  uploads/             comprovantes enviados
frontend/              index.html, style.css, app.js
INICIAR.bat            inicia tudo no Windows
```

## Testes

```
cd backend
npm test
```
26 testes que sobem a API real com um banco em memória: autenticação, validações, isolamento entre usuários,
regras de quilometragem, lembretes, comprovantes (upload, download e limites), cascata de exclusões, relatório
e integridade do banco (chaves estrangeiras e unicidade).

## Segurança

- Senhas com bcrypt; token JWT assinado (o segredo é gerado automaticamente em `backend/data/jwt-secret.txt`
  ou definido pela variável `JWT_SECRET`).
- Consultas SQL parametrizadas (sem concatenar dados do usuário) e escape de HTML no frontend.
- Comprovantes: apenas PDF, PNG e JPG, até 5 MB, salvos com nome aleatório.
- Cabeçalhos básicos de segurança nas respostas.

## Decisões e limitações

- **SQLite** foi escolhido por ser um banco relacional completo que não exige instalar nem configurar servidor.
  Como todo o acesso a dados fica em `src/`, a troca por PostgreSQL ou MySQL é uma evolução simples.
- A sessão é guardada no navegador (`localStorage`). Para produção, o ideal é HTTPS e cookies `HttpOnly`.
- Não há recuperação de senha nem envio de notificações dos lembretes (evoluções futuras).
- Não use dados reais sensíveis nesta versão.
